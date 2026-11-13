package dev.kpssos.platform.knowledgeengine.publication;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeStatus;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.BlockInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.ConceptInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.FactNodeInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.FactRefInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.PageBlockInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.PageInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.QuizMemberInput;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Reads one artifact's authoring state from the Spring {@code knowledge_engine} MIRROR tables — the inputs of
 * {@link PublishedBodyBuilder} and the publication status. The mirror carries the same ids and values as Core, so the
 * body built from it equals the body Core builds from its own tables at the same state.
 *
 * <p>Explicit, read-only SQL; joins the caller's transaction. Never reads a sibling schema.
 */
public final class MirrorArtifactReader {

  private final JdbcClient jdbc;

  public MirrorArtifactReader(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /**
   * The publication state of one artifact: its KE status and its Core version pointer (fact node / block).
   *
   * <p>A fact node has NO status column in Core (only {@code latest_published_version}): a non-null pointer is its
   * published state and a null pointer is {@code draft} — the only two states Core can express for it.
   */
  public record ArtifactState(KeArtifactKind kind, UUID id, KeStatus status, String legacySemver) {}

  /** Artifact ids of one kind strictly after {@code after} (uuid order = lowercase text order), at most {@code limit}. */
  public List<UUID> idsAfter(KeArtifactKind kind, UUID after, int limit) {
    String table = table(kind);
    String sql =
        "SELECT id::text FROM knowledge_engine." + table + (after == null ? "" : " WHERE id > ?::uuid") + " ORDER BY id LIMIT ?";
    JdbcClient.StatementSpec spec = jdbc.sql(sql);
    spec = after == null ? spec.param(limit) : spec.params(after.toString(), limit);
    return spec.query(String.class).list().stream().map(UUID::fromString).toList();
  }

  public Optional<ArtifactState> state(KeArtifactKind kind, UUID id) {
    String sql =
        switch (kind) {
          case Concept -> "SELECT lifecycle_status AS status, NULL::text AS semver FROM knowledge_engine.concept WHERE id = ?::uuid";
          case FactNode ->
              "SELECT CASE WHEN latest_published_version IS NULL THEN 'draft' ELSE 'published' END AS status,"
                  + " latest_published_version AS semver FROM knowledge_engine.fact_node WHERE id = ?::uuid";
          case Block -> "SELECT status, latest_published_version AS semver FROM knowledge_engine.block WHERE id = ?::uuid";
          case Page -> "SELECT status, NULL::text AS semver FROM knowledge_engine.page WHERE id = ?::uuid";
        };
    return jdbc.sql(sql)
        .param(id.toString())
        .query((rs, i) -> new ArtifactState(kind, id, KeStatus.fromWire(rs.getString("status")), rs.getString("semver")))
        .optional();
  }

  /** The builder input of a concept, or empty when it does not exist. */
  public Optional<ConceptInput> concept(UUID id) {
    return jdbc.sql(
            "SELECT canonical_name, short_definition, subject FROM knowledge_engine.concept WHERE id = ?::uuid")
        .param(id.toString())
        .query(
            (rs, i) ->
                new String[] {rs.getString("canonical_name"), rs.getString("short_definition"), rs.getString("subject")})
        .optional()
        .map(
            row -> {
              List<String> aliases =
                  jdbc.sql("SELECT alias FROM knowledge_engine.concept_alias WHERE concept_id = ?::uuid")
                      .param(id.toString())
                      .query(String.class)
                      .list();
              UUID redirect =
                  jdbc.sql("SELECT to_concept_id::text FROM knowledge_engine.concept_redirect WHERE from_concept_id = ?::uuid")
                      .param(id.toString())
                      .query(String.class)
                      .optional()
                      .map(UUID::fromString)
                      .orElse(null);
              return new ConceptInput(id, row[0], row[1], row[2], aliases, redirect);
            });
  }

  /** The builder input of a fact node at its published pointer, or empty without a pointer or version row. */
  public Optional<FactNodeInput> factNode(UUID id) {
    return jdbc.sql(
            "SELECT f.concept_id::text AS concept_id, f.volatility_tier, f.latest_published_version AS version,"
                + " v.canonical_value FROM knowledge_engine.fact_node f"
                + " JOIN knowledge_engine.fact_node_version v ON v.fact_node_id = f.id AND v.version = f.latest_published_version"
                + " WHERE f.id = ?::uuid")
        .param(id.toString())
        .query(
            (rs, i) ->
                new FactNodeInput(
                    id,
                    UUID.fromString(rs.getString("concept_id")),
                    rs.getString("volatility_tier"),
                    rs.getString("version"),
                    rs.getString("canonical_value")))
        .optional();
  }

  /** The builder input of a block at its published pointer, or empty without a pointer or version row. */
  public Optional<BlockInput> block(UUID id) {
    String key = id.toString();
    record Header(String type, String plane, String subject, String scope, UUID supportsRef, String version, JsonNode body) {}
    return jdbc.sql(
            "SELECT b.type, b.plane, b.subject, b.scope, b.supports_ref::text AS supports_ref,"
                + " b.latest_published_version AS version, v.body::text AS body FROM knowledge_engine.block b"
                + " JOIN knowledge_engine.block_version v ON v.block_id = b.id AND v.version = b.latest_published_version"
                + " WHERE b.id = ?::uuid")
        .param(key)
        .query(
            (rs, i) ->
                new Header(
                    rs.getString("type"),
                    rs.getString("plane"),
                    rs.getString("subject"),
                    rs.getString("scope"),
                    rs.getString("supports_ref") == null ? null : UUID.fromString(rs.getString("supports_ref")),
                    rs.getString("version"),
                    KeCanonicalJson.parseStrict(rs.getString("body"))))
        .optional()
        .map(
            h ->
                new BlockInput(
                    id,
                    h.type(),
                    h.plane(),
                    h.subject(),
                    h.scope(),
                    h.supportsRef(),
                    h.version(),
                    h.body(),
                    uuids("SELECT learning_objective_id::text FROM knowledge_engine.block_learning_objective WHERE block_id = ?::uuid", key),
                    uuids("SELECT concept_id::text FROM knowledge_engine.block_concept WHERE block_id = ?::uuid", key),
                    jdbc.sql("SELECT fact_node_id::text AS id, resolution_mode FROM knowledge_engine.block_fact_ref WHERE block_id = ?::uuid")
                        .param(key)
                        .query((rs, i) -> new FactRefInput(UUID.fromString(rs.getString("id")), rs.getString("resolution_mode")))
                        .list(),
                    jdbc.sql(
                            "SELECT assessment_block_id::text AS id, position FROM knowledge_engine.quiz_assessment"
                                + " WHERE quiz_block_id = ?::uuid")
                        .param(key)
                        .query((rs, i) -> new QuizMemberInput(UUID.fromString(rs.getString("id")), rs.getInt("position")))
                        .list()));
  }

  /** The builder input of a page, or empty when it does not exist. */
  public Optional<PageInput> page(UUID id) {
    String key = id.toString();
    return jdbc.sql("SELECT scope FROM knowledge_engine.page WHERE id = ?::uuid")
        .param(key)
        .query(String.class)
        .optional()
        .map(
            scope ->
                new PageInput(
                    id,
                    scope,
                    uuids("SELECT learning_objective_id::text FROM knowledge_engine.page_learning_objective WHERE page_id = ?::uuid", key),
                    jdbc.sql(
                            "SELECT position, block_id::text AS block_id, block_version, resolution_mode"
                                + " FROM knowledge_engine.page_block WHERE page_id = ?::uuid")
                        .param(key)
                        .query(
                            (rs, i) ->
                                new PageBlockInput(
                                    rs.getInt("position"),
                                    UUID.fromString(rs.getString("block_id")),
                                    rs.getString("block_version"),
                                    rs.getString("resolution_mode")))
                        .list()));
  }

  private List<UUID> uuids(String sql, String key) {
    return jdbc.sql(sql).param(key).query(String.class).list().stream().map(UUID::fromString).toList();
  }

  static String table(KeArtifactKind kind) {
    return switch (kind) {
      case Concept -> "concept";
      case FactNode -> "fact_node";
      case Block -> "block";
      case Page -> "page";
    };
  }
}
