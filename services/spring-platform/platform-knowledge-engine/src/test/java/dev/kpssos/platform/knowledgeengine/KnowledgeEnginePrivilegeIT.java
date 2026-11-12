package dev.kpssos.platform.knowledgeengine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning.Fixtures;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the migration / runtime PRIVILEGE seam (§M28 / §M9.6 R3) for both Knowledge
 * Engine roles. The migration owner provisions {@code knowledge_engine}; the runtime role and the
 * import-only backfill role get exactly V016's matrix and nothing on any sibling schema. The matrix
 * is asserted twice: from the catalog (every table x every privilege, every column UPDATE) and
 * behaviourally (real statements succeed or are refused with "permission denied").
 */
class KnowledgeEnginePrivilegeIT {

  private static final List<String> TABLE_PRIVILEGES = List.of("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER");
  private static final String RT = KnowledgeEngineProvisioning.RUNTIME_ROLE;
  private static final String BF = KnowledgeEngineProvisioning.BACKFILL_ROLE;

  private static Set<String> expectedRuntime(String table) {
    Set<String> expected = new java.util.HashSet<>();
    expected.add("SELECT");
    if (!KnowledgeEngineSchema.RUNTIME_READ_ONLY.contains(table)) expected.add("INSERT");
    if (table.equals(KnowledgeEngineSchema.RUNTIME_TABLE_UPDATABLE)) expected.add("UPDATE");
    if (KnowledgeEngineSchema.RUNTIME_DELETABLE.contains(table)) expected.add("DELETE");
    return expected;
  }

  private static Set<String> expectedBackfill(String table) {
    if (table.equals("platform_outbox")) return Set.of("INSERT");
    if (table.equals("backfill_checkpoint")) return Set.of("SELECT", "INSERT", "UPDATE");
    return Set.of("SELECT", "INSERT");
  }

  // ---- the catalog matrix --------------------------------------------------------------------------

  @Test
  void bothRolesHoldExactlyTheV016TablePrivilegeMatrix() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      List<String> mismatches = new ArrayList<>();
      for (String table : KnowledgeEngineSchema.allTables()) {
        for (String privilege : TABLE_PRIVILEGES) {
          for (Map.Entry<String, Boolean> role :
              Map.of(RT, expectedRuntime(table).contains(privilege), BF, expectedBackfill(table).contains(privilege)).entrySet()) {
            boolean actual =
                owner.sql("SELECT has_table_privilege(?, ?::regclass, ?)")
                    .params(role.getKey(), "knowledge_engine." + table, privilege)
                    .query(Boolean.class)
                    .single();
            if (actual != role.getValue()) mismatches.add(role.getKey() + " " + privilege + " " + table + " = " + actual);
          }
        }
      }
      assertThat(mismatches).isEmpty();
    }
  }

  @Test
  void onlyTheBriefC7ColumnsAreUpdatableByTheRuntimeRoleAndNoMirrorColumnByTheBackfillRole() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      List<Map<String, Object>> columns =
          owner.sql(
                  "SELECT c.relname AS t, a.attname AS col, has_column_privilege(?, c.oid, a.attnum, 'UPDATE') AS rt,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'UPDATE') AS bf"
                      + " FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace"
                      + " WHERE n.nspname = 'knowledge_engine' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped")
              .params(RT, BF)
              .query()
              .listOfRows();
      assertThat(columns).hasSizeGreaterThan(150);
      List<String> mismatches = new ArrayList<>();
      for (Map<String, Object> row : columns) {
        String table = (String) row.get("t");
        String column = (String) row.get("col");
        boolean expectRt =
            table.equals("platform_outbox") || KnowledgeEngineSchema.RUNTIME_COLUMN_UPDATES.getOrDefault(table, List.of()).contains(column);
        boolean expectBf = table.equals("backfill_checkpoint");
        if ((Boolean) row.get("rt") != expectRt) mismatches.add("runtime UPDATE " + table + "." + column);
        if ((Boolean) row.get("bf") != expectBf) mismatches.add("backfill UPDATE " + table + "." + column);
      }
      assertThat(mismatches).isEmpty();
    }
  }

  @Test
  void neitherRoleHasAnyGrantOutsideItsOwnSchemaNorCanItCreateObjects() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      for (String role : List.of(RT, BF)) {
        assertThat(
                owner.sql("SELECT count(*)::int FROM information_schema.role_table_grants WHERE grantee = ? AND table_schema <> 'knowledge_engine'")
                    .param(role)
                    .query(Integer.class)
                    .single())
            .as("%s has no table grant outside knowledge_engine", role)
            .isZero();
        assertThat(
                owner.sql(
                        "SELECT count(*)::int FROM pg_namespace WHERE nspname NOT IN ('knowledge_engine', 'public', 'pg_catalog', 'information_schema')"
                            + " AND nspname NOT LIKE 'pg_toast%' AND nspname NOT LIKE 'pg_temp%' AND has_schema_privilege(?, oid, 'USAGE')")
                    .param(role)
                    .query(Integer.class)
                    .single())
            .as("%s has USAGE on no sibling context schema", role)
            .isZero();
        assertThat(owner.sql("SELECT has_schema_privilege(?, 'knowledge_engine', 'CREATE')").param(role).query(Boolean.class).single()).isFalse();
      }
    }
  }

  // ---- runtime role, behaviourally ------------------------------------------------------------------------

  @Test
  void theRuntimeRoleCanInsertTheGraphAndUpdateOnlyTheCasAndRepointColumns() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient app = runtime.jdbc();
      assertThatCode(() -> Fixtures.parents(app)).doesNotThrowAnyException();

      String block = Fixtures.BLOCK.toString();
      assertThat(app.sql("UPDATE knowledge_engine.block SET status = 'review', updated_at = now() WHERE id = ?::uuid AND status = 'draft'").param(block).update())
          .isEqualTo(1);
      assertThat(app.sql("UPDATE knowledge_engine.concept SET canonical_name = 'renamed', updated_at = now() WHERE id = ?::uuid").param(Fixtures.CONCEPT.toString()).update())
          .isEqualTo(1);
      assertThat(app.sql("UPDATE knowledge_engine.rfc SET stage = 'review'").update()).isEqualTo(1);
      // the concept_redirect upsert (Core upsertRedirect) needs exactly UPDATE (to_concept_id)
      for (String target : List.of(Fixtures.CONCEPT_2.toString(), Fixtures.CONCEPT_2.toString())) {
        app.sql(
                "INSERT INTO knowledge_engine.concept_redirect (from_concept_id, to_concept_id) VALUES (?::uuid, ?::uuid)"
                    + " ON CONFLICT (from_concept_id) DO UPDATE SET to_concept_id = EXCLUDED.to_concept_id")
            .params(Fixtures.CONCEPT.toString(), target)
            .update();
      }
      // merge repoint + collision delete on block_concept and edge
      app.sql("INSERT INTO knowledge_engine.block_concept (block_id, concept_id) VALUES (?::uuid, ?::uuid)").params(block, Fixtures.CONCEPT.toString()).update();
      app.sql("UPDATE knowledge_engine.block_concept SET concept_id = ?::uuid").param(Fixtures.CONCEPT_2.toString()).update();
      app.sql("DELETE FROM knowledge_engine.block_concept").update();
      app.sql("INSERT INTO knowledge_engine.edge (id, from_id, to_id, edge_type, taxonomy_tier) VALUES (gen_random_uuid(), ?::uuid, ?::uuid, 'requires', 'core')")
          .params(Fixtures.CONCEPT.toString(), Fixtures.CONCEPT_2.toString())
          .update();
      app.sql("UPDATE knowledge_engine.edge SET from_id = ?::uuid").param(Fixtures.CONCEPT_2.toString()).update();
      app.sql("DELETE FROM knowledge_engine.edge").update();

      for (String forbidden :
          new String[] {
            "UPDATE knowledge_engine.concept SET subject = 'tarih'",
            "UPDATE knowledge_engine.concept SET id = id",
            "UPDATE knowledge_engine.block SET type = 'rule'",
            "UPDATE knowledge_engine.block SET scope = scope",
            "UPDATE knowledge_engine.block SET plane = plane",
            "UPDATE knowledge_engine.rfc SET proposed_by = proposed_by",
            "DELETE FROM knowledge_engine.concept",
            "DELETE FROM knowledge_engine.block",
            "DELETE FROM knowledge_engine.validation_rule",
            "TRUNCATE knowledge_engine.edge",
            "TRUNCATE knowledge_engine.stale_dependency_queue"
          }) {
        assertThatThrownBy(() -> app.sql(forbidden).update())
            .as("runtime role must be denied by PRIVILEGE (not by a missing column): %s", forbidden)
            .hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test
  void theRuntimeRoleCanAppendEvidenceButNeverRewriteItNorWriteTheBackfillOwnedTables() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient app = runtime.jdbc();
      Fixtures.parents(app);
      Fixtures.contentVersion(app, Fixtures.CONTENT_VERSION, Fixtures.BLOCK, 1);

      for (String table : KnowledgeEngineSchema.APPEND_ONLY_TABLES) {
        assertThatThrownBy(() -> app.sql("DELETE FROM knowledge_engine." + table).update()).as("DELETE %s", table).hasStackTraceContaining("permission denied");
        assertThatThrownBy(() -> app.sql("TRUNCATE knowledge_engine." + table).update()).as("TRUNCATE %s", table).hasStackTraceContaining("permission denied");
      }
      assertThatThrownBy(() -> app.sql("UPDATE knowledge_engine.content_version SET content_hash = content_hash").update()).hasStackTraceContaining("permission denied");
      assertThatThrownBy(
              () ->
                  app.sql("INSERT INTO knowledge_engine.knowledge_engine_role_grant (user_id, role, source, recorded_at) VALUES (gen_random_uuid(), 'author', 's', now())")
                      .update())
          .as("the role mirror is written by the backfill role only")
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(
              () ->
                  app.sql(
                          "INSERT INTO knowledge_engine.backfill_checkpoint (run_key, watermark, status, started_at, updated_at)"
                              + " VALUES ('k', 0, 'in_progress', now(), now())")
                      .update())
          .hasStackTraceContaining("permission denied");
      assertThat(app.sql("SELECT count(*)::int FROM knowledge_engine.backfill_checkpoint").query(Integer.class).single()).isZero();
    }
  }

  @Test
  void theRuntimeRoleCanSelectInsertAndUpdateTheOutboxButNeverDelete() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient app = runtime.jdbc();
      String eventId = UUID.randomUUID().toString();
      app.sql(
              "INSERT INTO knowledge_engine.platform_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)"
                  + " VALUES (?::uuid, 'knowledge_engine.content_version.published', '1.0.0', 'knowledge_engine_content_version', 'x', '{}'::jsonb)")
          .param(eventId)
          .update();
      assertThatCode(() -> app.sql("UPDATE knowledge_engine.platform_outbox SET processed_at = now() WHERE event_id = ?::uuid").param(eventId).update())
          .doesNotThrowAnyException();
      assertThatThrownBy(() -> app.sql("DELETE FROM knowledge_engine.platform_outbox").update()).hasStackTraceContaining("permission denied");
    }
  }

  // ---- backfill role, behaviourally --------------------------------------------------------------------------

  @Test
  void theBackfillRoleImportsEverythingButCanNeverRewriteOrDeleteAMirrorRow() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      JdbcClient bf = backfill.jdbc();
      assertThatCode(() -> Fixtures.parents(bf)).doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.appendOnlyRows(bf)).as("import of every evidence table incl. the role mirror").doesNotThrowAnyException();

      assertThatCode(
              () ->
                  bf.sql(
                          "INSERT INTO knowledge_engine.backfill_checkpoint (run_key, watermark, status, started_at, updated_at)"
                              + " VALUES ('run-1', 42, 'in_progress', now(), now())")
                      .update())
          .doesNotThrowAnyException();
      assertThatCode(() -> bf.sql("UPDATE knowledge_engine.backfill_checkpoint SET processed_count = 10, last_table = 'concept' WHERE run_key = 'run-1'").update())
          .doesNotThrowAnyException();
      bf.sql(
              "INSERT INTO knowledge_engine.platform_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)"
                  + " VALUES (gen_random_uuid(), 'knowledge_engine.content_version.published', '1.0.0', 'knowledge_engine_content_version', 'x', '{}'::jsonb)")
          .update();

      for (String forbidden :
          new String[] {
            "UPDATE knowledge_engine.block SET status = 'review'",
            "UPDATE knowledge_engine.concept SET canonical_name = 'x'",
            "UPDATE knowledge_engine.rfc SET stage = 'review'",
            "DELETE FROM knowledge_engine.edge",
            "DELETE FROM knowledge_engine.block_concept",
            "DELETE FROM knowledge_engine.stale_dependency_queue",
            "DELETE FROM knowledge_engine.backfill_checkpoint",
            "TRUNCATE knowledge_engine.concept",
            "SELECT * FROM knowledge_engine.platform_outbox",
            "UPDATE knowledge_engine.platform_outbox SET processed_at = now()"
          }) {
        assertThatThrownBy(() -> bf.sql(forbidden).query().listOfRows()).as("backfill role must be denied: %s", forbidden).hasStackTraceContaining("permission denied");
      }
    }
  }

  // ---- isolation -------------------------------------------------------------------------------------------

  @Test
  void neitherRoleCanRunDdlInItsOwnSchema() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      for (JdbcClient jdbc : List.of(runtime.jdbc(), backfill.jdbc())) {
        assertThatThrownBy(() -> jdbc.sql("CREATE TABLE knowledge_engine.sneaky (id int)").update()).hasStackTraceContaining("permission denied");
        assertThatThrownBy(() -> jdbc.sql("ALTER TABLE knowledge_engine.concept ADD COLUMN sneaky text").update()).hasStackTraceContaining("must be owner");
        assertThatThrownBy(() -> jdbc.sql("DROP TRIGGER trg_content_version_append_only ON knowledge_engine.content_version").update())
            .hasStackTraceContaining("must be owner");
        assertThatThrownBy(() -> jdbc.sql("ALTER TABLE knowledge_engine.block_version DISABLE TRIGGER ALL").update()).hasStackTraceContaining("must be owner");
      }
    }
  }

  @Test
  void theMigrationRoleAndTheContextRolesAreDistinctIdentities() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      String migrationRole = JdbcClient.create(p.ownerConnection()).sql("SELECT current_user").query(String.class).single();
      assertThat(migrationRole).startsWith("ke_owner_");
      assertThat(runtime.jdbc().sql("SELECT current_user").query(String.class).single()).isEqualTo(RT);
      assertThat(backfill.jdbc().sql("SELECT current_user").query(String.class).single()).isEqualTo(BF);
    }
  }

  @Test
  void neitherRoleCanReachAnySiblingContextTable() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      for (JdbcClient jdbc : List.of(runtime.jdbc(), backfill.jdbc())) {
        for (String table :
            new String[] {
              "public.platform_outbox",
              "account_lifecycle.account_standing",
              "curriculum_registry.curriculum_version",
              "curriculum_registry.topic_concept_mapping_link",
              "exam_catalog.exam_version",
              "preparation.preparation"
            }) {
          assertThatThrownBy(() -> jdbc.sql("SELECT * FROM " + table).query().listOfRows())
              .as("no cross-context read of %s", table)
              .hasStackTraceContaining("permission denied");
        }
      }
    }
  }

  @Test
  void aForeignRoleCannotReachTheKnowledgeEngineTables() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated()) {
      String foreignRole = "ke_foreign_" + Long.toHexString(System.nanoTime());
      String pw = "syn_foreign_pw";
      PostgresSupport.execAdmin("CREATE ROLE " + foreignRole + " LOGIN PASSWORD '" + pw + "'");
      try (HikariDataSource foreign = p.poolAs(foreignRole, pw)) {
        assertThatThrownBy(() -> JdbcClient.create(foreign).sql("SELECT * FROM knowledge_engine.concept").query().listOfRows())
            .hasStackTraceContaining("permission denied");
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreignRole);
      }
    }
  }

  // ---- the startup privilege guard -------------------------------------------------------------------------

  @Test
  void theStartupGuardAcceptsExactlyTheCanonicalRuntimeBoundary() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      assertThatCode(() -> new KnowledgeEngineRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce()).doesNotThrowAnyException();
    }
  }

  @Test
  void theStartupGuardRejectsTheBackfillIdentityBecauseItIsNotTheRuntimeBoundary() {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      assertThatThrownBy(() -> new KnowledgeEngineRuntimePrivilegeGuard(backfill, TestLoggers.noop()).enforce())
          .isInstanceOf(PlatformConfigurationException.class);
    }
  }

  /** Each pair is {drift, its exact inverse}: applied, the guard must fail closed; reverted, it must pass again. */
  @Test
  void theStartupGuardFailsClosedForAnOverPrivilegedRuntimeRole() {
    String[][] drifts = {
      {"GRANT DELETE ON knowledge_engine.concept TO " + RT, "REVOKE DELETE ON knowledge_engine.concept FROM " + RT},
      {"GRANT UPDATE (subject) ON knowledge_engine.concept TO " + RT, "REVOKE UPDATE (subject) ON knowledge_engine.concept FROM " + RT},
      {
        "GRANT UPDATE ON knowledge_engine.block TO " + RT,
        // a table-level REVOKE also drops the column grants, so the inverse re-grants the canonical columns
        "REVOKE UPDATE ON knowledge_engine.block FROM " + RT
            + "; GRANT UPDATE (status, latest_published_version, unit_owner_id, domain_owner_id, updated_at) ON knowledge_engine.block TO " + RT
      },
      {"GRANT UPDATE (canonical_value) ON knowledge_engine.fact_node_version TO " + RT, "REVOKE UPDATE (canonical_value) ON knowledge_engine.fact_node_version FROM " + RT},
      {"GRANT TRUNCATE ON knowledge_engine.edge TO " + RT, "REVOKE TRUNCATE ON knowledge_engine.edge FROM " + RT},
      {"GRANT REFERENCES ON knowledge_engine.concept TO " + RT, "REVOKE REFERENCES ON knowledge_engine.concept FROM " + RT},
      {"GRANT TRIGGER ON knowledge_engine.content_version TO " + RT, "REVOKE TRIGGER ON knowledge_engine.content_version FROM " + RT},
      {"GRANT INSERT ON knowledge_engine.knowledge_engine_role_grant TO " + RT, "REVOKE INSERT ON knowledge_engine.knowledge_engine_role_grant FROM " + RT},
      {"GRANT DELETE ON knowledge_engine.content_version TO " + RT, "REVOKE DELETE ON knowledge_engine.content_version FROM " + RT},
      {"GRANT DELETE ON knowledge_engine.platform_outbox TO " + RT, "REVOKE DELETE ON knowledge_engine.platform_outbox FROM " + RT},
      {"GRANT CREATE ON SCHEMA knowledge_engine TO " + RT, "REVOKE CREATE ON SCHEMA knowledge_engine FROM " + RT}
    };
    assertGuardFailsForEachDrift(drifts, "over-privilege");
  }

  @Test
  void theStartupGuardFailsClosedForAnUnderPrivilegedRuntimeRole() {
    String[][] drifts = {
      {"REVOKE INSERT ON knowledge_engine.block_version FROM " + RT, "GRANT INSERT ON knowledge_engine.block_version TO " + RT},
      {"REVOKE UPDATE (stage) ON knowledge_engine.rfc FROM " + RT, "GRANT UPDATE (stage) ON knowledge_engine.rfc TO " + RT},
      {"REVOKE UPDATE (latest_published_version) ON knowledge_engine.block FROM " + RT, "GRANT UPDATE (latest_published_version) ON knowledge_engine.block TO " + RT},
      {"REVOKE DELETE ON knowledge_engine.edge FROM " + RT, "GRANT DELETE ON knowledge_engine.edge TO " + RT},
      {"REVOKE UPDATE ON knowledge_engine.platform_outbox FROM " + RT, "GRANT UPDATE ON knowledge_engine.platform_outbox TO " + RT},
      {"REVOKE SELECT ON knowledge_engine.backfill_checkpoint FROM " + RT, "GRANT SELECT ON knowledge_engine.backfill_checkpoint TO " + RT},
      {"REVOKE USAGE ON SCHEMA knowledge_engine FROM " + RT, "GRANT USAGE ON SCHEMA knowledge_engine TO " + RT}
    };
    assertGuardFailsForEachDrift(drifts, "under-privilege");
  }

  private static void assertGuardFailsForEachDrift(String[][] drifts, String kind) {
    try (KnowledgeEngineProvisioning p = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      KnowledgeEngineRuntimePrivilegeGuard guard = new KnowledgeEngineRuntimePrivilegeGuard(runtime, TestLoggers.noop());
      for (String[] drift : drifts) {
        owner.sql(drift[0]).update();
        assertThatThrownBy(guard::enforce).as("%s must fail closed: %s", kind, drift[0]).isInstanceOf(PlatformConfigurationException.class);
        owner.sql(drift[1]).update();
        assertThatCode(guard::enforce).as("reverting %s restores the canonical boundary", drift[0]).doesNotThrowAnyException();
      }
    }
  }
}
