package dev.kpssos.platform.knowledgeengine.backfill;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.KeAuthoringSnapshotFailureCode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService.BackfillResult;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService.CommitHook;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService.Options;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService.Outcome;
import dev.kpssos.platform.knowledgeengine.backfill.BackfillCheckpointStore.Checkpoint;
import dev.kpssos.platform.knowledgeengine.backfill.BackfillRejection.Reason;
import dev.kpssos.platform.knowledgeengine.identity.ContentVersionIdentity;
import dev.kpssos.platform.knowledgeengine.publication.ContentVersionPublishedEvent;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — W5-F exit evidence: the Core authoring snapshot is backfilled through the import-only backfill
 * role with ids preserved, every published artifact gets exactly ONE {@code MIGRATION_BASELINE} ContentVersion (with
 * the golden content hash and its outbox event), every artifact gets a map row, the row hashes reconcile with the
 * snapshot, a crash inside ANY commit unit restarts cleanly, a re-run is a no-op, and everything Spring cannot import
 * faithfully is refused fail closed with a report.
 */
class AuthoringBackfillIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final Instant NOW = Instant.parse("2026-11-13T08:00:00.123456789Z");
  private static final Instant MIGRATION_TIME = Instant.parse("2026-11-13T08:00:00.123456Z");
  private static final Options SMALL = new Options(2, 3);
  private static final String C4 = "00000000-0000-4000-8000-0000000c0004";

  @TempDir Path dir;

  private static final class SimulatedCrash extends RuntimeException {
    private static final long serialVersionUID = 1L;
  }

  private static AuthoringBackfillService service(ContextBoundDataSource ds, Path dir, Options options, CommitHook hook) {
    return new AuthoringBackfillService(ds, new FileLegacyAuthoringSnapshotSource(dir), JSON, Clock.fixed(NOW, ZoneOffset.UTC), options, hook);
  }

  private static long count(JdbcClient jdbc, String table) {
    return jdbc.sql("SELECT count(*) FROM knowledge_engine." + table).query(Long.class).single();
  }

  private static long mirrorAndRoleRows(JdbcClient jdbc) {
    long total = count(jdbc, "knowledge_engine_role_grant");
    for (KeAuthoringTable t : AuthoringSnapshotTables.order()) {
      if (AuthoringSnapshotTables.isMirrorTable(t)) {
        total += count(jdbc, t.wireValue());
      }
    }
    return total;
  }

  private static Checkpoint checkpoint(JdbcClient jdbc, String runKey) {
    return new BackfillCheckpointStore(jdbc).find(runKey).orElseThrow();
  }

  /** The complete expected end state of a backfill of the unmodified fixture. */
  private static void assertBaselineOfTheFixture(JdbcClient owner, ContextBoundDataSource backfill, W5fFixtures.Snapshot s, Path export)
      throws Exception {
    // 1. every row reconciles with the snapshot (all 32 tables, role mirror included)
    AuthoringRowReconciler.Report report = new AuthoringRowReconciler(backfill.jdbc()).reconcile(new FileLegacyAuthoringSnapshotSource(export));
    assertThat(report.tables()).hasSize(32);
    assertThat(report.tables()).allSatisfy(t -> assertThat(t.clean()).as(t.toString()).isTrue());

    // 2. one MIGRATION_BASELINE ContentVersion per published artifact, golden hash, deterministic id
    List<Map<String, Object>> versions =
        owner.sql(
                "SELECT id::text AS id, artifact_kind, artifact_id::text AS artifact_id, publish_sequence, legacy_semver, content_hash,"
                    + " origin, published_at, published_at_source, body::text AS body FROM knowledge_engine.content_version")
            .query()
            .listOfRows();
    assertThat(versions).hasSize(s.expectedContentHashes.size());
    Map<String, String> actualHashes = new LinkedHashMap<>();
    for (Map<String, Object> v : versions) {
      String kind = (String) v.get("artifact_kind");
      UUID artifact = UUID.fromString((String) v.get("artifact_id"));
      actualHashes.put(kind + ":" + artifact, (String) v.get("content_hash"));
      assertThat(UUID.fromString((String) v.get("id"))).isEqualTo(ContentVersionIdentity.of(kind, artifact, 1));
      assertThat(v.get("publish_sequence")).isEqualTo(1);
      assertThat(v.get("origin")).isEqualTo("MIGRATION_BASELINE");
      assertThat(v.get("published_at_source")).isEqualTo("MIGRATION_TIME");
      assertThat(((java.sql.Timestamp) v.get("published_at")).toInstant()).isEqualTo(MIGRATION_TIME);
      assertThat(v.get("legacy_semver") == null).isEqualTo(kind.equals("concept") || kind.equals("page"));
    }
    assertThat(actualHashes).isEqualTo(s.expectedContentHashes);

    // 3. exactly one identity-only outbox event per ContentVersion
    List<String> envelopes = owner.sql("SELECT envelope::text FROM knowledge_engine.platform_outbox").query(String.class).list();
    assertThat(envelopes).hasSize(versions.size());
    for (String text : envelopes) {
      JsonNode e = JSON.readTree(text);
      assertThat(e.path("type").asText()).isEqualTo(ContentVersionPublishedEvent.EVENT_TYPE);
      assertThat(e.path("causationId").isNull()).isTrue();
      assertThat(e.path("aggregateVersion").asLong()).isEqualTo(1);
      JsonNode p = e.path("payload");
      List<String> fields = new java.util.ArrayList<>();
      p.fieldNames().forEachRemaining(fields::add);
      assertThat(fields).containsExactlyInAnyOrderElementsOf(ContentVersionPublishedEvent.PAYLOAD_FIELDS);
      assertThat(p.path("publishedAt").asText()).isEqualTo("2026-11-13T08:00:00.123456Z");
      assertThat(actualHashes.get(p.path("artifactKind").asText() + ":" + p.path("artifactId").asText())).isEqualTo(p.path("contentHash").asText());
      assertThat(e.path("eventId").asText())
          .isEqualTo(ContentVersionIdentity.publishedEventId(UUID.fromString(p.path("contentVersionId").asText())).toString());
    }

    // 4. every artifact has exactly one map row with the D1 disposition
    Map<String, String> dispositions = new LinkedHashMap<>();
    owner.sql("SELECT artifact_kind || ':' || artifact_id AS a, disposition, legacy_ref, reason, content_version_id::text AS cv FROM knowledge_engine.legacy_ke_artifact_map")
        .query()
        .listOfRows()
        .forEach(r -> assertThat(dispositions.put((String) r.get("a"), (String) r.get("disposition"))).as("one row per artifact").isNull());
    long artifacts = count(owner, "concept") + count(owner, "fact_node") + count(owner, "block") + count(owner, "page");
    assertThat(dispositions).hasSize((int) artifacts);
    assertThat(dispositions)
        .containsEntry("concept:00000000-0000-4000-8000-0000000c0001", "CONTENT_VERSION")
        .containsEntry("concept:00000000-0000-4000-8000-0000000c0002", "CONTENT_VERSION")
        .containsEntry("concept:00000000-0000-4000-8000-0000000c0003", "NO_CONTENT_VERSION")
        .containsEntry("concept:" + C4, "UNPUBLISHED")
        .containsEntry("fact_node:00000000-0000-4000-8000-0000000f0001", "CONTENT_VERSION")
        .containsEntry("fact_node:00000000-0000-4000-8000-0000000f0002", "UNPUBLISHED")
        .containsEntry("block:00000000-0000-4000-8000-0000000b0001", "CONTENT_VERSION")
        .containsEntry("block:00000000-0000-4000-8000-0000000b0002", "CONTENT_VERSION")
        .containsEntry("block:00000000-0000-4000-8000-0000000b0003", "UNPUBLISHED")
        .containsEntry("block:00000000-0000-4000-8000-0000000b0004", "NO_CONTENT_VERSION")
        .containsEntry("page:00000000-0000-4000-8000-0000000e0001", "CONTENT_VERSION")
        .containsEntry("page:00000000-0000-4000-8000-0000000e0002", "UNPUBLISHED");
    assertThat(
            owner.sql("SELECT legacy_ref FROM knowledge_engine.legacy_ke_artifact_map WHERE artifact_id = '00000000-0000-4000-8000-0000000b0004'")
                .query(String.class)
                .single())
        .isEqualTo("block:00000000-0000-4000-8000-0000000b0004@1.0.0!baseline:deprecated");
    assertThat(
            owner.sql("SELECT reason FROM knowledge_engine.legacy_ke_artifact_map WHERE disposition = 'NO_CONTENT_VERSION'")
                .query(String.class)
                .list())
        .allMatch(r -> r.startsWith("D1: "));

    // 5. the role mirror: one snapshot row per Core role assignment
    assertThat(
            owner.sql("SELECT count(*) FROM knowledge_engine.knowledge_engine_role_grant WHERE source = 'core-snapshot:w7'")
                .query(Long.class)
                .single())
        .isGreaterThanOrEqualTo(2L);
  }

  private Path pages(W5fFixtures.Snapshot s, int rowsPerPage) {
    W5fFixtures.writePages(s, dir, rowsPerPage);
    return dir;
  }

  // ===================================================================================================================

  @Test
  void backfillsTheSnapshotBaselinesEveryArtifactAndAReRunIsANoOp() throws Exception {
    W5fFixtures.Snapshot s = W5fFixtures.fixture();
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      Path export = pages(s, 2);

      BackfillResult first = service(backfill, export, SMALL, CommitHook.NONE).run("core-snapshot-w7");
      assertThat(first.outcome()).isEqualTo(Outcome.COMPLETED);
      assertThat(first.watermark()).isEqualTo(7);
      long snapshotRows = s.tables.values().stream().mapToLong(List::size).sum();
      long roleRows = s.rows(KeAuthoringTable.ProfileRoleAssignment).size();
      assertThat(first.rowsInserted()).isEqualTo(snapshotRows - roleRows);
      assertThat(first.roleGrantsInserted()).isEqualTo(roleRows);
      assertThat(first.contentVersionsMinted()).isEqualTo(6);
      assertThat(first.mapRowsRecorded()).isEqualTo(12);
      assertBaselineOfTheFixture(owner, backfill, s, export);
      Checkpoint done = checkpoint(owner, "core-snapshot-w7");
      assertThat(done.completed()).isTrue();
      assertThat(done.startedAt()).isEqualTo(MIGRATION_TIME);
      assertThat(done.processedCount()).isEqualTo(snapshotRows + 12);

      // re-run of the completed run key: a no-op as a whole
      long rowsBefore = mirrorAndRoleRows(owner);
      BackfillResult again = service(backfill, export, SMALL, CommitHook.NONE).run("core-snapshot-w7");
      assertThat(again.outcome()).isEqualTo(Outcome.ALREADY_COMPLETED);
      assertThat(again.unitsCommitted()).isZero();
      assertThat(mirrorAndRoleRows(owner)).isEqualTo(rowsBefore);
      assertThat(checkpoint(owner, "core-snapshot-w7")).isEqualTo(done);

      // a NEW run key over the populated mirror: idempotent by preserved ids — every row verified, nothing minted;
      // only a new role snapshot (its own recorded_at) is appended to the role log
      Clock later = Clock.fixed(NOW.plusSeconds(3600), ZoneOffset.UTC);
      BackfillResult fresh =
          new AuthoringBackfillService(backfill, new FileLegacyAuthoringSnapshotSource(export), JSON, later, SMALL, CommitHook.NONE).run("second-pass");
      assertThat(fresh.outcome()).isEqualTo(Outcome.COMPLETED);
      assertThat(fresh.rowsInserted()).isZero();
      assertThat(fresh.rowsVerified()).isEqualTo(snapshotRows - roleRows);
      assertThat(fresh.contentVersionsMinted()).isZero();
      assertThat(fresh.mapRowsRecorded()).isZero();
      assertThat(count(owner, "content_version")).isEqualTo(6);
      assertThat(count(owner, "platform_outbox")).isEqualTo(6);
      assertThat(count(owner, "legacy_ke_artifact_map")).isEqualTo(12);
      assertThat(count(owner, "knowledge_engine_role_grant")).isEqualTo(2 * roleRows);
      assertBaselineOfTheFixture(owner, backfill, s, export);
    }
  }

  @Test
  void aCrashInsideEveryCommitUnitRestartsCleanlyAndConverges() throws Exception {
    W5fFixtures.Snapshot s = W5fFixtures.fixture();
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      Path export = pages(s, 2);
      // every invocation commits ONE unit and then crashes INSIDE the next one (before its COMMIT)
      CommitHook crashSecond =
          unit -> {
            if (unit.ordinal() == 2) {
              throw new SimulatedCrash();
            }
          };
      int crashes = 0;
      String previousPosition = null;
      while (true) {
        try {
          BackfillResult result = service(backfill, export, SMALL, crashSecond).run("crashy");
          assertThat(result.outcome()).isEqualTo(Outcome.COMPLETED);
          break;
        } catch (SimulatedCrash crash) {
          crashes++;
          Checkpoint cp = checkpoint(owner, "crashy");
          String position = cp.lastTable() + "|" + cp.lastKey();
          assertThat(position).as("each restart advances exactly one unit").isNotEqualTo(previousPosition);
          previousPosition = position;
          assertThat(cp.completed()).isFalse();
          // the crashed unit left nothing behind: the committed rows are exactly what the checkpoint covers
          if (!BackfillCheckpointStore.PUBLICATION_PHASE.equals(cp.lastTable())) {
            assertThat(mirrorAndRoleRows(owner)).isEqualTo(cp.processedCount());
            assertThat(count(owner, "content_version")).isZero();
          }
          // a ContentVersion and its event are always committed together
          assertThat(count(owner, "platform_outbox")).isEqualTo(count(owner, "content_version"));
          assertThat(crashes).as("the run must converge").isLessThan(200);
        }
      }
      // pages of 2 rows over 32 tables + the whole block table as one unit + baseline batches of 3 + completion
      assertThat(crashes).isGreaterThan(32);
      assertBaselineOfTheFixture(owner, backfill, s, export);
      assertThat(service(backfill, export, SMALL, CommitHook.NONE).run("crashy").outcome()).isEqualTo(Outcome.ALREADY_COMPLETED);
    }
  }

  @Test
  void aResumeAgainstAReplacedExportIsStale() {
    W5fFixtures.Snapshot s = W5fFixtures.fixture();
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      Path export = pages(s, 2);
      CommitHook crashSecond =
          unit -> {
            if (unit.ordinal() == 2) {
              throw new SimulatedCrash();
            }
          };
      assertThatThrownBy(() -> service(backfill, export, SMALL, crashSecond).run("stale")).isInstanceOf(SimulatedCrash.class);
      s.watermark = 8;
      W5fFixtures.writePages(s, export, 2);
      SnapshotSourceException stale =
          catchThrowableOfType(SnapshotSourceException.class, () -> service(backfill, export, SMALL, CommitHook.NONE).run("stale"));
      assertThat(stale.code()).isEqualTo(KeAuthoringSnapshotFailureCode.SNAPSHOTSTALE);
    }
  }

  @Test
  void aKeyHoldingDifferentContentIsRefusedAndNeverRewritten() {
    W5fFixtures.Snapshot s = W5fFixtures.fixture();
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      owner.sql(
              "INSERT INTO knowledge_engine.concept (id, unit_owner_id, domain_owner_id, created_at, updated_at, canonical_name,"
                  + " short_definition, subject, lifecycle_status) VALUES (?::uuid, ?::uuid, ?::uuid, now(), now(), 'Taslak kavram',"
                  + " 'başka içerik', 'cografya', 'draft')")
          .params(C4, "00000000-0000-4000-8000-0000000a0001", "00000000-0000-4000-8000-0000000a0002")
          .update();
      Path export = pages(s, 2);

      BackfillRejectedException refused =
          catchThrowableOfType(BackfillRejectedException.class, () -> service(backfill, export, SMALL, CommitHook.NONE).run("conflict"));
      assertThat(refused.rejections()).singleElement().satisfies(r -> {
        assertThat(r.unit()).isEqualTo("concept");
        assertThat(r.rowKey()).isEqualTo("{\"id\":\"" + C4 + "\"}");
        assertThat(r.reason()).isEqualTo(Reason.CONFLICTING_EXISTING_ROW);
      });
      // the first concept page committed; the refused page (c0003 + c0004) left nothing behind
      Checkpoint cp = checkpoint(owner, "conflict");
      assertThat(cp.lastTable()).isEqualTo("concept");
      assertThat(cp.processedCount()).isEqualTo(2);
      assertThat(count(owner, "concept")).isEqualTo(3);
      assertThat(owner.sql("SELECT short_definition FROM knowledge_engine.concept WHERE id = ?::uuid").param(C4).query(String.class).single())
          .isEqualTo("başka içerik");
      // the refusal is stable: a re-run refuses the same row again from the same checkpoint
      assertThatThrownBy(() -> service(backfill, export, SMALL, CommitHook.NONE).run("conflict")).isInstanceOf(BackfillRejectedException.class);
      assertThat(checkpoint(owner, "conflict").lastKey()).isEqualTo(cp.lastKey());
    }
  }

  @Test
  void rowsSpringIsStricterAboutAreReportedTogetherFailClosed() {
    W5fFixtures.Snapshot s =
        W5fFixtures.fixture()
            .with(
                x -> {
                  List<com.fasterxml.jackson.databind.node.ObjectNode> versions = x.rows(KeAuthoringTable.FactNodeVersion);
                  versions.get(0).put("canonical_value", 15); // a number in a text column: stored, but reads back as text
                  versions.get(1).put("note", "a column Spring does not have");
                  versions.get(2).put("version", "v0.1.0"); // Spring CHECK fact_node_version_version_format_check
                });
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      Path export = pages(s, 1000);
      BackfillRejectedException refused =
          catchThrowableOfType(BackfillRejectedException.class, () -> service(backfill, export, Options.DEFAULTS, CommitHook.NONE).run("strict"));
      assertThat(refused.rejections()).extracting(BackfillRejection::reason)
          .containsExactly(Reason.ENCODING_MISMATCH, Reason.COLUMN_MISMATCH, Reason.CONSTRAINT_VIOLATION);
      assertThat(refused.rejections()).allMatch(r -> r.unit().equals("fact_node_version"));
      assertThat(refused.rejections().get(2).detail()).contains("23514").contains("fact_node_version_version_format_check");
      assertThat(refused.getMessage()).doesNotContain("a column Spring does not have");
      assertThat(count(owner, "fact_node_version")).isZero();
      assertThat(checkpoint(owner, "strict").lastTable()).isEqualTo("fact_node");
    }
  }

  @Test
  void aSupportsRefCycleAndAPublishedBlockWithoutAPointerFailClosed() {
    String b3 = "00000000-0000-4000-8000-0000000b0003";
    String b4 = "00000000-0000-4000-8000-0000000b0004";
    W5fFixtures.Snapshot cyclic = W5fFixtures.fixture().with(x -> x.row(KeAuthoringTable.Block, "id", b4).put("supports_ref", b3));
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      BackfillRejectedException refused =
          catchThrowableOfType(BackfillRejectedException.class, () -> service(backfill, pages(cyclic, 2), SMALL, CommitHook.NONE).run("cycle"));
      assertThat(refused.rejections()).extracting(BackfillRejection::reason).containsOnly(Reason.SELF_REFERENCE_CYCLE);
      assertThat(refused.rejections()).hasSize(2);
      assertThat(count(owner, "block")).isZero();
    }

    W5fFixtures.Snapshot unpublishable = W5fFixtures.fixture().with(x -> x.row(KeAuthoringTable.Block, "id", b3).put("status", "published"));
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      BackfillRejectedException refused =
          catchThrowableOfType(
              BackfillRejectedException.class, () -> service(backfill, pages(unpublishable, 2), new Options(2, 100), CommitHook.NONE).run("unpub"));
      assertThat(refused.rejections()).singleElement().satisfies(r -> {
        assertThat(r.unit()).isEqualTo("publication:block");
        assertThat(r.rowKey()).isEqualTo(b3);
        assertThat(r.reason()).isEqualTo(Reason.UNPUBLISHABLE_ARTIFACT);
      });
      // the whole baseline unit rolled back; the import stays committed
      assertThat(count(owner, "content_version")).isZero();
      assertThat(count(owner, "platform_outbox")).isZero();
      assertThat(count(owner, "legacy_ke_artifact_map")).isZero();
      assertThat(count(owner, "block")).isEqualTo(4);
      assertThat(checkpoint(owner, "unpub").lastTable()).isEqualTo("profile_role_assignment");
    }
  }

  @Test
  void aSnapshotThatSkipsATableOrBreaksKeyOrderIsRefused() throws Exception {
    W5fFixtures.Snapshot s = W5fFixtures.fixture();
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      Path export = pages(s, 1000);
      // drop the (empty) derived_source page: the table is never emitted
      try (Stream<Path> files = Files.list(export)) {
        for (Path f : files.toList()) {
          if (Files.readString(f).contains("\"table\":\"derived_source\"")) {
            Files.delete(f);
          }
        }
      }
      BackfillRejectedException skipped =
          catchThrowableOfType(BackfillRejectedException.class, () -> service(backfill, export, Options.DEFAULTS, CommitHook.NONE).run("skip"));
      assertThat(skipped.rejections()).singleElement().satisfies(r -> {
        assertThat(r.reason()).isEqualTo(Reason.PAGE_SEQUENCE);
        assertThat(r.unit()).isEqualTo("glossary_entry");
      });
      assertThat(checkpoint(owner, "skip").lastTable()).isEqualTo("edge");
    }

    W5fFixtures.Snapshot unordered = W5fFixtures.fixture().with(x -> java.util.Collections.reverse(x.rows(KeAuthoringTable.Concept)));
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      BackfillRejectedException refused =
          catchThrowableOfType(
              BackfillRejectedException.class, () -> service(backfill, pages(unordered, 1000), Options.DEFAULTS, CommitHook.NONE).run("order"));
      assertThat(refused.rejections()).extracting(BackfillRejection::reason).containsOnly(Reason.OUT_OF_ORDER);
      assertThat(count(owner, "concept")).isZero();
    }
  }

  @Test
  void runsOnlyOnTheBackfillDataSourceAndTheRuntimeRoleCannotImport() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      assertThatThrownBy(() -> service(runtime, dir, SMALL, CommitHook.NONE)).isInstanceOf(IllegalArgumentException.class);
      // the runtime role may not write the role mirror or the checkpoint (V016): the import is the backfill role's job
      assertThatThrownBy(
              () ->
                  runtime.jdbc()
                      .sql("INSERT INTO knowledge_engine.backfill_checkpoint (run_key, watermark, status, started_at, updated_at)"
                          + " VALUES ('x', 0, 'in_progress', now(), now())")
                      .update())
          .isInstanceOf(org.springframework.dao.DataAccessException.class);
      assertThatThrownBy(
              () ->
                  runtime.jdbc()
                      .sql("INSERT INTO knowledge_engine.knowledge_engine_role_grant (user_id, role, source, recorded_at)"
                          + " VALUES ('00000000-0000-4000-8000-0000000a0001', 'author', 'x', now())")
                      .update())
          .isInstanceOf(org.springframework.dao.DataAccessException.class);
    }
  }
}
