package dev.kpssos.platform.knowledgeengine.application.graph;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringSnapshotTables;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The explicit SQL of the graph apply over the {@code knowledge_engine} MIRROR tables (W5-G1). Package-private: the
 * W5-A root repository seam has no graph methods and stays untouched (brief §3.4); everything the appliers need lives
 * here. Every statement joins the caller's transaction (the {@link JdbcClient} of the runtime context DataSource) and
 * writes only what the runtime role {@code kpss_knowledge_engine_app} is granted by V016 (INSERT on the mirror,
 * column-scoped UPDATE and the three table DELETEs of the brief C7 scan). Every write records the rows it touched in
 * the {@link ApplyContext} — BEFORE a delete or re-key, so the old key is kept, exactly like the Core recorder's
 * {@code touchWhere}.
 *
 * <p>Values come from the fact; nothing here generates an id or a clock. Timestamps are bound as RFC 3339 text and
 * cast to {@code timestamptz}; uuids as text cast to {@code uuid}; {@code text[]} columns from a JSON array (order kept).
 */
final class GraphMirror {

  private static final String KE = "knowledge_engine.";
  private static final String TEXT_ARRAY = "ARRAY(SELECT v FROM jsonb_array_elements_text(?::jsonb) WITH ORDINALITY AS a(v, i) ORDER BY i)";

  private final JdbcClient jdbc;
  private final ApplyContext ctx;

  GraphMirror(JdbcClient jdbc, ApplyContext ctx) {
    this.jdbc = jdbc;
    this.ctx = ctx;
  }

  // ---- generic ------------------------------------------------------------------------------------------------------

  /** Touches every row of {@code table} whose {@code column} equals {@code value} (call BEFORE re-keying or deleting). */
  List<ObjectNode> touchWhere(KeAuthoringTable table, String column, UUID value) {
    List<ObjectNode> keys =
        jdbc.sql("SELECT to_jsonb(t)::text FROM " + KE + table.wireValue() + " t WHERE t." + column + " = ?::uuid")
            .param(value.toString())
            .query(String.class)
            .list()
            .stream()
            .map(text -> AuthoringSnapshotTables.keyObject(table, KeCanonicalJson.parseStrict(text)))
            .toList();
    keys.forEach(k -> ctx.touch(table, k));
    return keys;
  }

  // ---- concept ------------------------------------------------------------------------------------------------------

  /** {@code (canonical_name, lifecycle_status)} of a concept. */
  record ConceptState(String canonicalName, String lifecycleStatus) {}

  Optional<ConceptState> concept(UUID id) {
    return jdbc.sql("SELECT canonical_name, lifecycle_status FROM " + KE + "concept WHERE id = ?::uuid")
        .param(id.toString())
        .query((rs, i) -> new ConceptState(rs.getString(1), rs.getString(2)))
        .optional();
  }

  void insertConcept(UUID id, UUID unitOwner, UUID domainOwner, String createdAt, String updatedAt, String canonicalName, String shortDefinition, String subject, String status) {
    jdbc.sql(
            "INSERT INTO " + KE + "concept (id, unit_owner_id, domain_owner_id, created_at, updated_at, canonical_name, short_definition,"
                + " subject, lifecycle_status) VALUES (?::uuid, ?::uuid, ?::uuid, ?::timestamptz, ?::timestamptz, ?, ?, ?, ?)")
        .params(id.toString(), unitOwner.toString(), domainOwner.toString(), createdAt, updatedAt, canonicalName, shortDefinition, subject, status)
        .update();
    ctx.touch(KeAuthoringTable.Concept, ApplyContext.key("id", id));
  }

  void insertAlias(UUID conceptId, String alias) {
    jdbc.sql("INSERT INTO " + KE + "concept_alias (concept_id, alias) VALUES (?::uuid, ?)").params(conceptId.toString(), alias).update();
    ctx.touch(KeAuthoringTable.ConceptAlias, ApplyContext.key("concept_id", conceptId, "alias", alias));
  }

  /** CAS rename. @return true iff the row still had {@code expectedName} and was updated */
  boolean renameConceptIfCurrent(UUID id, String expectedName, String newName, String updatedAt) {
    int n =
        jdbc.sql("UPDATE " + KE + "concept SET canonical_name = ?, updated_at = ?::timestamptz WHERE id = ?::uuid AND canonical_name = ?")
            .params(newName, updatedAt, id.toString(), expectedName)
            .update();
    if (n == 1) {
      ctx.touch(KeAuthoringTable.Concept, ApplyContext.key("id", id));
    }
    return n == 1;
  }

  /** CAS status change. @return true iff the row still had {@code expectedStatus} and was updated */
  boolean setConceptStatusIfCurrent(UUID id, String expectedStatus, String newStatus, String updatedAt) {
    int n =
        jdbc.sql("UPDATE " + KE + "concept SET lifecycle_status = ?, updated_at = ?::timestamptz WHERE id = ?::uuid AND lifecycle_status = ?")
            .params(newStatus, updatedAt, id.toString(), expectedStatus)
            .update();
    if (n == 1) {
      ctx.touch(KeAuthoringTable.Concept, ApplyContext.key("id", id));
    }
    return n == 1;
  }

  void insertLifecycleEvent(UUID id, UUID conceptId, String op, ObjectNode payload, UUID actor, String reason, String createdAt) {
    jdbc.sql(
            "INSERT INTO " + KE + "concept_lifecycle_event (id, concept_id, op, payload, actor, reason, created_at)"
                + " VALUES (?::uuid, ?::uuid, ?, ?::jsonb, ?::uuid, ?, ?::timestamptz)")
        .params(id.toString(), conceptId.toString(), op, KeCanonicalJson.canonicalize(payload), actor.toString(), reason, createdAt)
        .update();
    ctx.touch(KeAuthoringTable.ConceptLifecycleEvent, ApplyContext.key("id", id));
  }

  Optional<UUID> redirectTarget(UUID from) {
    return jdbc.sql("SELECT to_concept_id::text FROM " + KE + "concept_redirect WHERE from_concept_id = ?::uuid")
        .param(from.toString())
        .query(String.class)
        .optional()
        .map(UUID::fromString);
  }

  /** {@code ConceptRepository.upsertRedirect}: insert, or move the existing redirect of {@code from} to {@code to}. */
  void upsertRedirect(UUID from, UUID to) {
    jdbc.sql(
            "INSERT INTO " + KE + "concept_redirect (from_concept_id, to_concept_id) VALUES (?::uuid, ?::uuid)"
                + " ON CONFLICT (from_concept_id) DO UPDATE SET to_concept_id = EXCLUDED.to_concept_id")
        .params(from.toString(), to.toString())
        .update();
    ctx.touch(KeAuthoringTable.ConceptRedirect, ApplyContext.key("from_concept_id", from));
  }

  // ---- concept merge repoints (Core: the five `repointConcept` repository methods, same statements, same order) ----

  void repointFactNodes(UUID loser, UUID winner) {
    touchWhere(KeAuthoringTable.FactNode, "concept_id", loser);
    jdbc.sql("UPDATE " + KE + "fact_node SET concept_id = ?::uuid WHERE concept_id = ?::uuid").params(winner.toString(), loser.toString()).update();
  }

  /** {@code BlockRepository.repointConcept}: drop the loser rows whose block already links the winner, move the rest. */
  void repointBlockConcepts(UUID loser, UUID winner) {
    touchWhere(KeAuthoringTable.BlockConcept, "concept_id", loser);
    jdbc.sql(
            "DELETE FROM " + KE + "block_concept l WHERE l.concept_id = ?::uuid AND l.block_id IN"
                + " (SELECT w.block_id FROM " + KE + "block_concept w WHERE w.concept_id = ?::uuid)")
        .params(loser.toString(), winner.toString())
        .update();
    List<String> moved =
        jdbc.sql("UPDATE " + KE + "block_concept SET concept_id = ?::uuid WHERE concept_id = ?::uuid RETURNING block_id::text")
            .params(winner.toString(), loser.toString())
            .query(String.class)
            .list();
    moved.forEach(blockId -> ctx.touch(KeAuthoringTable.BlockConcept, ApplyContext.key("block_id", blockId, "concept_id", winner)));
  }

  void repointGlossary(UUID loser, UUID winner) {
    touchWhere(KeAuthoringTable.GlossaryEntry, "concept_ref", loser);
    jdbc.sql("UPDATE " + KE + "glossary_entry SET concept_ref = ?::uuid WHERE concept_ref = ?::uuid").params(winner.toString(), loser.toString()).update();
  }

  void repointLearningObjectives(UUID loser, UUID winner) {
    touchWhere(KeAuthoringTable.LearningObjective, "concept_id", loser);
    jdbc.sql("UPDATE " + KE + "learning_objective SET concept_id = ?::uuid WHERE concept_id = ?::uuid").params(winner.toString(), loser.toString()).update();
  }

  /** {@code EdgeRepository.repointConcept}: outgoing then incoming, each deduplicated against the winner's own edges. */
  void repointEdges(UUID loser, UUID winner) {
    touchWhere(KeAuthoringTable.Edge, "from_id", loser);
    touchWhere(KeAuthoringTable.Edge, "to_id", loser);
    jdbc.sql(
            "DELETE FROM " + KE + "edge l WHERE l.from_id = ?::uuid AND EXISTS (SELECT 1 FROM " + KE + "edge w"
                + " WHERE w.from_id = ?::uuid AND w.to_id = l.to_id AND w.edge_type = l.edge_type)")
        .params(loser.toString(), winner.toString())
        .update();
    jdbc.sql("UPDATE " + KE + "edge SET from_id = ?::uuid WHERE from_id = ?::uuid").params(winner.toString(), loser.toString()).update();
    jdbc.sql(
            "DELETE FROM " + KE + "edge l WHERE l.to_id = ?::uuid AND EXISTS (SELECT 1 FROM " + KE + "edge w"
                + " WHERE w.to_id = ?::uuid AND w.from_id = l.from_id AND w.edge_type = l.edge_type)")
        .params(loser.toString(), winner.toString())
        .update();
    jdbc.sql("UPDATE " + KE + "edge SET to_id = ?::uuid WHERE to_id = ?::uuid").params(winner.toString(), loser.toString()).update();
  }

  /** The {@code edge_type} of every direct edge between {@code a} and {@code b}, in either direction. */
  List<String> directEdgeTypes(UUID a, UUID b) {
    return jdbc.sql(
            "SELECT edge_type FROM " + KE + "edge WHERE (from_id = ?::uuid AND to_id = ?::uuid) OR (from_id = ?::uuid AND to_id = ?::uuid)")
        .params(a.toString(), b.toString(), b.toString(), a.toString())
        .query(String.class)
        .list();
  }

  // ---- fact node ----------------------------------------------------------------------------------------------------

  /** A fact node's version pointer ({@code Optional.empty()} inside = no published version). */
  Optional<Optional<String>> factNodePointer(UUID id) {
    return jdbc.sql("SELECT latest_published_version FROM " + KE + "fact_node WHERE id = ?::uuid")
        .param(id.toString())
        .query((rs, i) -> Optional.ofNullable(rs.getString(1)))
        .optional();
  }

  void insertFactNode(UUID id, UUID unitOwner, UUID domainOwner, String createdAt, String updatedAt, UUID conceptId, String volatilityTier) {
    jdbc.sql(
            "INSERT INTO " + KE + "fact_node (id, unit_owner_id, domain_owner_id, created_at, updated_at, concept_id, volatility_tier,"
                + " latest_published_version) VALUES (?::uuid, ?::uuid, ?::uuid, ?::timestamptz, ?::timestamptz, ?::uuid, ?, NULL)")
        .params(id.toString(), unitOwner.toString(), domainOwner.toString(), createdAt, updatedAt, conceptId.toString(), volatilityTier)
        .update();
    ctx.touch(KeAuthoringTable.FactNode, ApplyContext.key("id", id));
  }

  void insertFactNodeVersion(UUID factNodeId, String version, String canonicalValue, String createdAt) {
    jdbc.sql(
            "INSERT INTO " + KE + "fact_node_version (fact_node_id, version, canonical_value, created_at)"
                + " VALUES (?::uuid, ?, ?, ?::timestamptz)")
        .params(factNodeId.toString(), version, canonicalValue, createdAt)
        .update();
    ctx.touch(KeAuthoringTable.FactNodeVersion, ApplyContext.key("fact_node_id", factNodeId, "version", version));
  }

  boolean factNodeVersionExists(UUID factNodeId, String version) {
    return jdbc.sql("SELECT count(*) FROM " + KE + "fact_node_version WHERE fact_node_id = ?::uuid AND version = ?")
            .params(factNodeId.toString(), version)
            .query(Long.class)
            .single()
        > 0;
  }

  /** CAS promote ({@code IS NOT DISTINCT FROM}: a null expected pointer matches only a null pointer). */
  boolean promoteFactNodeIfCurrent(UUID id, String candidate, String expectedPointer, String updatedAt) {
    int n =
        jdbc.sql(
                "UPDATE " + KE + "fact_node SET latest_published_version = ?, updated_at = ?::timestamptz"
                    + " WHERE id = ?::uuid AND latest_published_version IS NOT DISTINCT FROM ?::text")
            .params(candidate, updatedAt, id.toString(), expectedPointer)
            .update();
    if (n == 1) {
      ctx.touch(KeAuthoringTable.FactNode, ApplyContext.key("id", id));
    }
    return n == 1;
  }

  // ---- review evidence ----------------------------------------------------------------------------------------------

  boolean hasApproval(String contentRef, String contentVersion) {
    return jdbc.sql("SELECT count(*) FROM " + KE + "review_record WHERE content_ref = ? AND content_version = ? AND outcome = 'approve'")
            .params(contentRef, contentVersion)
            .query(Long.class)
            .single()
        > 0;
  }

  void insertReviewRecord(UUID id, String contentRef, String contentVersion, UUID reviewerId, String outcome, JsonNode violatedCodes, String ruleVersions, String createdAt) {
    jdbc.sql(
            "INSERT INTO " + KE + "review_record (id, content_ref, content_version, reviewer_id, outcome, violated_codes, rule_versions, created_at)"
                + " VALUES (?::uuid, ?, ?, ?::uuid, ?, " + TEXT_ARRAY + ", ?, ?::timestamptz)")
        .params(id.toString(), contentRef, contentVersion, reviewerId.toString(), outcome, KeCanonicalJson.canonicalize(violatedCodes), ruleVersions, createdAt)
        .update();
    ctx.touch(KeAuthoringTable.ReviewRecord, ApplyContext.key("id", id));
  }

  void insertValidationResult(UUID id, long seq, String entityRef, String version, String overall, JsonNode violatedCodes, JsonNode loci, String registryVersion) {
    jdbc.sql(
            "INSERT INTO " + KE + "validation_result (id, seq, entity_ref, version, overall, violated_codes, loci, registry_version)"
                + " VALUES (?::uuid, ?, ?, ?, ?, " + TEXT_ARRAY + ", " + TEXT_ARRAY + ", ?)")
        .params(
            id.toString(),
            seq,
            entityRef,
            version,
            overall,
            KeCanonicalJson.canonicalize(violatedCodes),
            KeCanonicalJson.canonicalize(loci),
            registryVersion)
        .update();
    ctx.touch(KeAuthoringTable.ValidationResult, ApplyContext.key("id", id));
  }

  // ---- block --------------------------------------------------------------------------------------------------------

  /** {@code (status, latest_published_version)} of a block. */
  record BlockState(String status, String pointer) {}

  Optional<BlockState> block(UUID id) {
    return jdbc.sql("SELECT status, latest_published_version FROM " + KE + "block WHERE id = ?::uuid")
        .param(id.toString())
        .query((rs, i) -> new BlockState(rs.getString(1), rs.getString(2)))
        .optional();
  }

  void insertBlock(
      UUID id, UUID unitOwner, UUID domainOwner, String createdAt, String updatedAt, String type, String plane, String subject, String status, String scope, UUID supportsRef) {
    jdbc.sql(
            "INSERT INTO " + KE + "block (id, unit_owner_id, domain_owner_id, created_at, updated_at, type, plane, subject, status, scope,"
                + " latest_published_version, supports_ref) VALUES (?::uuid, ?::uuid, ?::uuid, ?::timestamptz, ?::timestamptz, ?, ?, ?, ?, ?,"
                + " NULL, ?::uuid)")
        .params(
            id.toString(),
            unitOwner.toString(),
            domainOwner.toString(),
            createdAt,
            updatedAt,
            type,
            plane,
            subject,
            status,
            scope,
            supportsRef == null ? null : supportsRef.toString())
        .update();
    ctx.touch(KeAuthoringTable.Block, ApplyContext.key("id", id));
  }

  void insertBlockVersion(UUID blockId, String version, JsonNode body, String createdAt, UUID createdBy) {
    jdbc.sql(
            "INSERT INTO " + KE + "block_version (block_id, version, body, created_at, created_by)"
                + " VALUES (?::uuid, ?, ?::jsonb, ?::timestamptz, ?::uuid)")
        .params(blockId.toString(), version, KeCanonicalJson.canonicalize(body), createdAt, createdBy == null ? null : createdBy.toString())
        .update();
    ctx.touch(KeAuthoringTable.BlockVersion, ApplyContext.key("block_id", blockId, "version", version));
  }

  boolean blockVersionExists(UUID blockId, String version) {
    return jdbc.sql("SELECT count(*) FROM " + KE + "block_version WHERE block_id = ?::uuid AND version = ?")
            .params(blockId.toString(), version)
            .query(Long.class)
            .single()
        > 0;
  }

  boolean setBlockStatusIfCurrent(UUID id, String expectedStatus, String newStatus, String updatedAt) {
    int n =
        jdbc.sql("UPDATE " + KE + "block SET status = ?, updated_at = ?::timestamptz WHERE id = ?::uuid AND status = ?")
            .params(newStatus, updatedAt, id.toString(), expectedStatus)
            .update();
    if (n == 1) {
      ctx.touch(KeAuthoringTable.Block, ApplyContext.key("id", id));
    }
    return n == 1;
  }

  /** {@code BlockRepository.publishLatestVersionIfCurrent}: published, pointer = the most recently created version. */
  boolean publishLatestBlockVersionIfCurrent(UUID id, String expectedStatus, String updatedAt) {
    int n =
        jdbc.sql(
                "UPDATE " + KE + "block b SET status = 'published', latest_published_version = (SELECT v.version FROM " + KE + "block_version v"
                    + " WHERE v.block_id = b.id ORDER BY v.created_at DESC LIMIT 1), updated_at = ?::timestamptz"
                    + " WHERE b.id = ?::uuid AND b.status = ?")
            .params(updatedAt, id.toString(), expectedStatus)
            .update();
    if (n == 1) {
      ctx.touch(KeAuthoringTable.Block, ApplyContext.key("id", id));
    }
    return n == 1;
  }

  boolean promoteBlockIfCurrent(UUID id, String candidate, String expectedPointer, String updatedAt) {
    int n =
        jdbc.sql(
                "UPDATE " + KE + "block SET latest_published_version = ?, updated_at = ?::timestamptz"
                    + " WHERE id = ?::uuid AND status = 'published' AND latest_published_version = ?")
            .params(candidate, updatedAt, id.toString(), expectedPointer)
            .update();
    if (n == 1) {
      ctx.touch(KeAuthoringTable.Block, ApplyContext.key("id", id));
    }
    return n == 1;
  }

  // ---- page ---------------------------------------------------------------------------------------------------------

  void insertPage(UUID id, UUID unitOwner, UUID domainOwner, String createdAt, String updatedAt, String status, String scope) {
    jdbc.sql(
            "INSERT INTO " + KE + "page (id, unit_owner_id, domain_owner_id, created_at, updated_at, status, scope)"
                + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::timestamptz, ?::timestamptz, ?, ?)")
        .params(id.toString(), unitOwner.toString(), domainOwner.toString(), createdAt, updatedAt, status, scope)
        .update();
    ctx.touch(KeAuthoringTable.Page, ApplyContext.key("id", id));
  }

  boolean setPageStatusIfCurrent(UUID id, String expectedStatus, String newStatus, String updatedAt) {
    int n =
        jdbc.sql("UPDATE " + KE + "page SET status = ?, updated_at = ?::timestamptz WHERE id = ?::uuid AND status = ?")
            .params(newStatus, updatedAt, id.toString(), expectedStatus)
            .update();
    if (n == 1) {
      ctx.touch(KeAuthoringTable.Page, ApplyContext.key("id", id));
    }
    return n == 1;
  }

  List<UUID> pageBlockIds(UUID pageId) {
    return jdbc.sql("SELECT block_id::text FROM " + KE + "page_block WHERE page_id = ?::uuid ORDER BY position")
        .param(pageId.toString())
        .query(String.class)
        .list()
        .stream()
        .map(UUID::fromString)
        .toList();
  }

  void insertPageBlock(UUID pageId, UUID blockId, String blockVersion, int position, String resolutionMode) {
    jdbc.sql(
            "INSERT INTO " + KE + "page_block (page_id, block_id, block_version, position, resolution_mode) VALUES (?::uuid, ?::uuid, ?, ?, ?)")
        .params(pageId.toString(), blockId.toString(), blockVersion, position, resolutionMode)
        .update();
    ctx.touch(KeAuthoringTable.PageBlock, ApplyContext.key("page_id", pageId, "position", position));
  }

  // ---- edge ---------------------------------------------------------------------------------------------------------

  /** The other end of every {@code edgeType} edge incident to {@code nodeId} (outgoing targets and incoming sources). */
  List<UUID> neighboursByType(UUID nodeId, String edgeType) {
    return jdbc.sql(
            "SELECT to_id::text FROM " + KE + "edge WHERE from_id = ?::uuid AND edge_type = ?"
                + " UNION SELECT from_id::text FROM " + KE + "edge WHERE to_id = ?::uuid AND edge_type = ?")
        .params(nodeId.toString(), edgeType, nodeId.toString(), edgeType)
        .query(String.class)
        .list()
        .stream()
        .map(UUID::fromString)
        .toList();
  }

  List<String> outgoingRequires(String nodeId) {
    return jdbc.sql("SELECT to_id::text FROM " + KE + "edge WHERE from_id = ?::uuid AND edge_type = 'requires'")
        .param(nodeId)
        .query(String.class)
        .list();
  }

  void insertEdge(UUID id, UUID fromId, UUID toId, String edgeType, String taxonomyTier) {
    jdbc.sql("INSERT INTO " + KE + "edge (id, from_id, to_id, edge_type, taxonomy_tier) VALUES (?::uuid, ?::uuid, ?::uuid, ?, ?)")
        .params(id.toString(), fromId.toString(), toId.toString(), edgeType, taxonomyTier)
        .update();
    ctx.touch(KeAuthoringTable.Edge, ApplyContext.key("id", id));
  }
}
