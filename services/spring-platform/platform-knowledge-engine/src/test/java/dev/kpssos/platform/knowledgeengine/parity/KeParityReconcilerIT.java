package dev.kpssos.platform.knowledgeengine.parity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringSnapshotTables;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.parity.KeParityFinding.Category;
import dev.kpssos.platform.knowledgeengine.parity.KeParityReport.TablePolicy;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowCorpus;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowHarness;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowResult;
import dev.kpssos.platform.knowledgeengine.shadow.KeShadowSnapshot;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * W5-I — the watermark reconciliation over the REAL W5-G2 Core op corpus (every review / validation / governance op, the
 * graph ops its scenario needs, three unresolved-actor facts), on real PostgreSQL 17:
 *
 * <ul>
 *   <li>Core side = an in-memory authoring snapshot at W ({@link KeShadowSnapshot}: the corpus pre-op state with the
 *       recorded facts 1..W applied, every table exported in the row encoding — the same pages the Core exporter writes);
 *   <li>Spring side = a Knowledge Engine datastore backfilled at watermark 0 whose shadow consumer ({@code KeShadowConsumer
 *       .create}) drained every fact from a real platform backbone.
 * </ul>
 *
 * Proven: a CLEAN report over the full corpus (position, 32 per-table digests, every ContentVersion hash, every
 * published head, governance state, ordered transitions); the deterministic artifact; the {@code parity_report} row
 * through the runtime role; and the injected drifts — a Core row, a Spring row and a content body (both the Spring
 * ContentVersion and Core's published body) — each ALWAYS detected with the drifted table and key named; a watermark
 * mismatch; and a known difference (stale dependency queue) that is listed but never a parity failure.
 */
class KeParityReconcilerIT {

  private static KeShadowHarness harness;
  private static KeShadowSnapshot full;
  private static KeShadowSnapshot beforeLast;
  private static int factCount;

  @BeforeAll
  static void drainTheWholeCorpus() {
    factCount = KeShadowCorpus.load(KeShadowCorpus.W5G2).facts().size();
    Map<Integer, KeShadowSnapshot> snapshots = KeShadowSnapshot.w5g2At(factCount - 1, factCount);
    full = snapshots.get(factCount);
    beforeLast = snapshots.get(factCount - 1);
    harness = KeShadowHarness.w5g2();
    harness.publish(harness.texts);
    KeShadowResult drained = harness.consumer().drainToQuiescence(500, 50);
    assertThat(drained.incidents()).as("no parity incident while draining").isZero();
    assertThat(drained.appliedSequence()).isEqualTo(factCount);
  }

  @AfterAll
  static void close() {
    if (harness != null) {
      harness.close();
    }
  }

  private static KeParityReport reconcile(dev.kpssos.platform.knowledgeengine.backfill.LegacyAuthoringSnapshotSource core) {
    return KeParityReconciler.consistent(harness.runtime.dataSource()).reconcile(core);
  }

  private static String describe(KeParityReport report) {
    return report.drifts().stream().map(f -> f.category() + " " + f.table() + " " + f.key()).toList().toString();
  }

  // ---- clean -----------------------------------------------------------------------------------------------------------

  @Test
  void the_full_corpus_reconciles_clean() {
    KeParityReport report = reconcile(full);

    assertThat(report.drifts()).as(describe(report)).isEmpty();
    assertThat(report.verdict()).isEqualTo("CLEAN");
    assertThat(report.watermark()).isEqualTo(factCount);
    assertThat(report.spring().watermarkSource()).isEqualTo(KeParityReport.SpringState.APPLY_CURSOR);
    assertThat(report.spring().watermark()).isEqualTo((long) factCount);
    assertThat(report.spring().unresolvedActorCount()).as("W3-4: unresolved actors are applied and counted").isGreaterThanOrEqualTo(3);
    assertThat(report.spring().parityIncidentCount()).isZero();

    assertThat(report.tables()).hasSize(AuthoringSnapshotTables.order().size());
    for (KeParityReport.TableResult t : report.tables()) {
      if (t.policy() == TablePolicy.STRICT) {
        assertThat(t.equal()).as(t.table() + " digests").isTrue();
      }
    }
    assertThat(report.table("concept").coreRows()).isGreaterThan(0);
    assertThat(report.table("review_record").coreRows()).isGreaterThan(0);
    assertThat(report.table("profile_role_assignment").policy()).isEqualTo(TablePolicy.KNOWN_DIFFERENCE);
    assertThat(report.table("stale_dependency_queue").policy()).isEqualTo(TablePolicy.KNOWN_DIFFERENCE);

    assertThat(report.contentVersions()).isNotEmpty().allMatch(KeParityReport.ContentVersionEntry::bodyHashMatches);
    assertThat(report.contentVersions()).anyMatch(cv -> cv.origin().equals("LEGACY_SHADOW"));
    assertThat(report.publishedHeads()).isNotEmpty().allMatch(KeParityReport.PublishedHead::matches);
    assertThat(report.governance()).anyMatch(g -> g.aspect().equals("rfc.stage") && "release".equals(g.coreValue()));
    assertThat(report.governance()).allMatch(KeParityReport.GovernanceEntry::matches);
    assertThat(report.transitions()).anyMatch(g -> g.kind().equals("review_record") && g.core().size() >= 2);
    assertThat(report.transitions()).allMatch(KeParityReport.TransitionGroup::matches);
  }

  @Test
  void the_artifact_is_deterministic_and_the_report_is_recorded_through_the_runtime_role(@TempDir Path dir) throws Exception {
    KeParityReport first = reconcile(full);
    KeParityReport second = reconcile(full);
    assertThat(second.artifactText()).isEqualTo(first.artifactText());
    assertThat(second.artifactSha256()).isEqualTo(first.artifactSha256());

    Path artifact = dir.resolve("parity.json");
    String sha = KeParityReportWriter.writeArtifact(first, artifact);
    assertThat(Files.readString(artifact)).isEqualTo(first.artifactText());
    assertThat(sha).isEqualTo(first.artifactSha256()).matches("[0-9a-f]{64}");
    JsonNode parsed = KeCanonicalJson.parseStrict(Files.readString(artifact));
    assertThat(parsed.get("schema").asText()).isEqualTo(KeParityReport.SCHEMA);
    assertThat(parsed.get("verdict").asText()).isEqualTo("CLEAN");

    UUID id = KeParityReportWriter.record(harness.runtime.jdbc(), first, sha);
    Map<String, Object> row =
        harness.owner().sql("SELECT watermark, verdict, drift_count, artifact_sha256, summary::text AS summary FROM knowledge_engine.parity_report WHERE id = ?::uuid")
            .param(id.toString())
            .query()
            .singleRow();
    assertThat(((Number) row.get("watermark")).longValue()).isEqualTo(factCount);
    assertThat(row.get("verdict")).isEqualTo("CLEAN");
    assertThat(((Number) row.get("drift_count")).intValue()).isZero();
    assertThat(row.get("artifact_sha256")).isEqualTo(sha);
    assertThat(KeCanonicalJson.parseStrict((String) row.get("summary")).get("tables").size()).isEqualTo(AuthoringSnapshotTables.order().size());
  }

  // ---- injected drift: always detected, table + key named ------------------------------------------------------------

  private static String conceptKey() {
    List<ObjectNode> concepts = full.rows(KeAuthoringTable.Concept);
    assertThat(concepts).isNotEmpty();
    return AuthoringSnapshotTables.rowKey(KeAuthoringTable.Concept, concepts.get(0));
  }

  private static String idOf(String canonicalKey) {
    return KeCanonicalJson.parseStrict(canonicalKey).get("id").asText();
  }

  @Test
  void a_drifted_spring_row_is_detected_with_its_table_and_key() {
    String key = conceptKey();
    String id = idOf(key);
    String original =
        harness.owner().sql("SELECT short_definition FROM knowledge_engine.concept WHERE id = ?::uuid").param(id).query(String.class).single();
    harness.owner().sql("UPDATE knowledge_engine.concept SET short_definition = ? WHERE id = ?::uuid").params(original + " (drift)", id).update();
    try {
      KeParityReport report = reconcile(full);
      assertThat(report.verdict()).isEqualTo("DRIFT");
      assertThat(report.drifts()).contains(new KeParityFinding(Category.ROW_HASH_MISMATCH, "concept", key, "the row hashes differ"));
      assertThat(report.table("concept").mismatched()).containsExactly(key);
    } finally {
      harness.owner().sql("UPDATE knowledge_engine.concept SET short_definition = ? WHERE id = ?::uuid").params(original, id).update();
    }
    assertThat(reconcile(full).clean()).as("restored").isTrue();
  }

  @Test
  void a_drifted_core_row_is_detected_with_its_table_and_key() {
    String key = conceptKey();
    KeParityReport edited =
        reconcile(DriftedSnapshot.editing(full, KeAuthoringTable.Concept, key, row -> row.put("canonical_name", row.get("canonical_name").asText() + " x")));
    assertThat(edited.verdict()).isEqualTo("DRIFT");
    assertThat(edited.drifts()).anyMatch(f -> f.category() == Category.ROW_HASH_MISMATCH && f.table().equals("concept") && f.key().equals(key));

    KeParityReport dropped = reconcile(DriftedSnapshot.editing(full, KeAuthoringTable.Concept, key, row -> null));
    assertThat(dropped.drifts()).anyMatch(f -> f.category() == Category.ROW_EXTRA_IN_SPRING && f.table().equals("concept") && f.key().equals(key));

    ObjectNode alias = JsonNodeFactory.instance.objectNode().put("concept_id", idOf(key)).put("alias", "w5i-injected-alias");
    KeParityReport added = reconcile(DriftedSnapshot.adding(full, KeAuthoringTable.ConceptAlias, alias));
    String aliasKey = AuthoringSnapshotTables.rowKey(KeAuthoringTable.ConceptAlias, alias);
    assertThat(added.drifts()).anyMatch(f -> f.category() == Category.ROW_MISSING_IN_SPRING && f.table().equals("concept_alias") && f.key().equals(aliasKey));
  }

  @Test
  void a_drifted_spring_content_body_is_detected_with_its_artifact_and_sequence() {
    Map<String, Object> cv =
        harness.owner().sql("SELECT id::text AS id, artifact_kind, artifact_id::text AS artifact_id, publish_sequence, body::text AS body"
                + " FROM knowledge_engine.content_version ORDER BY artifact_kind, artifact_id, publish_sequence LIMIT 1")
            .query()
            .singleRow();
    String id = (String) cv.get("id");
    String body = (String) cv.get("body");
    ObjectNode drifted = (ObjectNode) KeCanonicalJson.parseStrict(body).deepCopy();
    drifted.put("artifactId", "00000000-0000-4000-8000-0000000000ff");
    String key = cv.get("artifact_kind") + ":" + cv.get("artifact_id") + "#" + cv.get("publish_sequence");
    // the evidence table is append-only even for its owner: only a superuser in replica mode can forge it
    String forge = "SET session_replication_role = replica; UPDATE knowledge_engine.content_version SET body = '%s'::jsonb WHERE id = '%s'::uuid";
    PostgresSupport.execAdminOn(harness.ke.adminUrl, String.format(forge, KeCanonicalJson.canonicalize(drifted).replace("'", "''"), id));
    try {
      KeParityReport report = reconcile(full);
      assertThat(report.drifts())
          .contains(new KeParityFinding(Category.CONTENT_VERSION_HASH_MISMATCH, "content_version", key, "content_hash is not the hash of the stored body"));
      assertThat(report.contentVersions()).anyMatch(e -> e.id().equals(id) && !e.bodyHashMatches());
    } finally {
      PostgresSupport.execAdminOn(harness.ke.adminUrl, String.format(forge, body.replace("'", "''"), id));
    }
    assertThat(reconcile(full).clean()).as("restored").isTrue();
  }

  @Test
  void a_drifted_core_published_body_is_detected_on_the_version_row_and_the_published_head() {
    KeParityReport clean = reconcile(full);
    KeParityReport.PublishedHead block =
        clean.publishedHeads().stream().filter(h -> h.artifactKind().equals("block")).findFirst().orElseThrow();
    ObjectNode blockRow =
        full.rows(KeAuthoringTable.Block).stream().filter(r -> r.get("id").asText().equals(block.artifactId())).findFirst().orElseThrow();
    ObjectNode versionKey =
        JsonNodeFactory.instance.objectNode().put("block_id", block.artifactId()).put("version", blockRow.get("latest_published_version").asText());
    String key = KeCanonicalJson.canonicalize(versionKey);

    KeParityReport report =
        reconcile(DriftedSnapshot.editing(full, KeAuthoringTable.BlockVersion, key, row -> {
          ((ObjectNode) row.get("body")).put("w5iDrift", true);
          return row;
        }));
    assertThat(report.drifts()).anyMatch(f -> f.category() == Category.ROW_HASH_MISMATCH && f.table().equals("block_version") && f.key().equals(key));
    assertThat(report.drifts())
        .anyMatch(f -> f.category() == Category.PUBLISHED_HEAD_MISMATCH && f.key().equals("block:" + block.artifactId()));
  }

  @Test
  void the_snapshot_transaction_and_the_plain_reads_give_the_same_report() {
    KeParityReport plain = new KeParityReconciler(harness.runtime.jdbc()).reconcile(full);
    KeParityReport consistent = reconcile(full);
    assertThat(consistent.artifactText()).isEqualTo(plain.artifactText());
    // the snapshot transaction is read-only and leaves nothing open: a later write through the same pool still works
    assertThat(harness.runtime.jdbc().sql("SELECT current_setting('transaction_read_only')").query(String.class).single()).isEqualTo("off");
  }

  @Test
  void a_duplicated_core_snapshot_key_is_a_drift_never_a_silent_overwrite() {
    String key = conceptKey();
    ObjectNode row =
        full.rows(KeAuthoringTable.Concept).stream()
            .filter(r -> AuthoringSnapshotTables.rowKey(KeAuthoringTable.Concept, r).equals(key))
            .findFirst()
            .orElseThrow()
            .deepCopy();
    row.put("canonical_name", row.get("canonical_name").asText() + " (tampered twin)");
    KeParityReport report = reconcile(DriftedSnapshot.adding(full, KeAuthoringTable.Concept, row));
    assertThat(report.verdict()).isEqualTo("DRIFT");
    assertThat(report.drifts())
        .containsExactly(new KeParityFinding(Category.DUPLICATE_SNAPSHOT_KEY, "concept", key, "the Core snapshot holds this key more than once"));
  }

  @Test
  void a_spring_position_behind_or_ahead_of_the_snapshot_is_a_drift() {
    KeParityReport report = reconcile(beforeLast);
    assertThat(report.drifts()).anyMatch(f -> f.category() == Category.WATERMARK_MISMATCH);
  }

  @Test
  void a_known_difference_is_listed_but_never_a_parity_failure() {
    // a queue row Core holds and the stream never mirrors (brief 7 W4-4)
    ObjectNode row = JsonNodeFactory.instance.objectNode().put("id", "00000000-0000-4000-8000-0000000005d1");
    KeParityReport report = reconcile(DriftedSnapshot.adding(full, KeAuthoringTable.StaleDependencyQueue, row));
    assertThat(report.verdict()).isEqualTo("CLEAN");
    assertThat(report.knownDifferences())
        .containsExactly(
            new KeParityFinding(
                Category.ROW_MISSING_IN_SPRING,
                "stale_dependency_queue",
                AuthoringSnapshotTables.rowKey(KeAuthoringTable.StaleDependencyQueue, row),
                "the Spring row is missing (" + KeParityReconciler.KNOWN_DIFFERENCE_TABLES.get(KeAuthoringTable.StaleDependencyQueue) + ")"));
  }
}
