package dev.kpssos.platform.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import dev.kpssos.platform.learning.LearningProvisioning.Fixtures;
import dev.kpssos.platform.learning.LearningRuntimePrivilegeGuard.Boundary;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the migration / runtime PRIVILEGE seam (§M28 / §M9.6 R3) of both Learning roles
 * (WAVE7_EXECUTION_BRIEF §4 W7-A). The matrix is asserted from the catalog (every table x every privilege, every column,
 * every function) and behaviourally (real statements succeed or are refused with "permission denied"). The runtime role
 * has no DDL, no UPDATE / DELETE on the evidence / audit / contributor tables and no raw INSERT / UPDATE on the cursor /
 * receipt / incident / report tables — EXECUTE on the six write paths only. The backfill role holds the import and
 * per-user re-baseline grants (W7-E: upsert / replace mutable state, append evidence, advance run / checkpoint) and
 * never reaches the shadow tables. The matrix and both function lists are read from {@link LearningSchema}; the
 * invariants that must never move (append-only for both roles, no raw shadow write, no settled helper) are pinned here.
 */
class LearningPrivilegeIT {

  private static final List<String> TABLE_PRIVILEGES = List.of("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER");
  private static final String RT = LearningProvisioning.RUNTIME_ROLE;
  private static final String BF = LearningProvisioning.BACKFILL_ROLE;
  private static final String PERMISSION_DENIED = "42501";

  private static String deniedState(Runnable statement) {
    try {
      statement.run();
      return "OK";
    } catch (RuntimeException e) {
      return LearningProvisioning.sqlState(e);
    }
  }

  // ---- the catalog matrix --------------------------------------------------------------------------------------

  @Test
  void bothRolesHoldExactlyTheV019TablePrivilegeMatrix() {
    try (LearningProvisioning p = LearningProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      List<String> mismatches = new ArrayList<>();
      for (String table : LearningSchema.TABLES) {
        for (String privilege : TABLE_PRIVILEGES) {
          for (Map.Entry<String, Set<String>> role :
              Map.of(RT, LearningSchema.RUNTIME_PRIVILEGES.get(table), BF, LearningSchema.BACKFILL_PRIVILEGES.get(table)).entrySet()) {
            boolean actual =
                owner.sql("SELECT has_table_privilege(?, ?::regclass, ?)").params(role.getKey(), "learning." + table, privilege).query(Boolean.class).single();
            if (actual != role.getValue().contains(privilege)) {
              mismatches.add(role.getKey() + " " + privilege + " " + table + " = " + actual);
            }
          }
        }
      }
      assertThat(mismatches).isEmpty();
      // the brief's headline facts, read from the same matrix
      for (String table : LearningSchema.APPEND_ONLY_TABLES) {
        assertThat(LearningSchema.RUNTIME_PRIVILEGES.get(table)).as("no runtime UPDATE / DELETE on %s", table).doesNotContain("UPDATE", "DELETE");
        assertThat(LearningSchema.BACKFILL_PRIVILEGES.get(table)).as("no backfill UPDATE / DELETE on %s", table).doesNotContain("UPDATE", "DELETE");
      }
      for (String table : List.of("learning_evidence", "glk_contributor", "sr_merge_audit", "sr_merge_contributor", "learning_unmapped")) {
        assertThat(LearningSchema.APPEND_ONLY_TABLES).as("%s stays append-only", table).contains(table);
      }
      for (String table : LearningSchema.SHADOW_TABLES) {
        assertThat(LearningSchema.RUNTIME_PRIVILEGES.get(table)).as("no raw write on %s", table).containsExactly("SELECT");
        assertThat(LearningSchema.BACKFILL_PRIVILEGES.get(table)).as("the backfill never reaches %s", table).isEmpty();
      }
    }
  }

  @Test
  void noColumnLevelGrantWidensTheTableMatrix() {
    try (LearningProvisioning p = LearningProvisioning.migrated()) {
      List<Map<String, Object>> columns =
          p.owner()
              .sql(
                  "SELECT c.relname AS t, a.attname AS col,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'SELECT') AS rs, has_column_privilege(?, c.oid, a.attnum, 'INSERT') AS ri,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'UPDATE') AS ru, has_column_privilege(?, c.oid, a.attnum, 'REFERENCES') AS rr,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'SELECT') AS bs, has_column_privilege(?, c.oid, a.attnum, 'INSERT') AS bi,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'UPDATE') AS bu, has_column_privilege(?, c.oid, a.attnum, 'REFERENCES') AS br"
                      + " FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace"
                      + " WHERE n.nspname = 'learning' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped")
              .params(RT, RT, RT, RT, BF, BF, BF, BF)
              .query()
              .listOfRows();
      assertThat(columns).hasSizeGreaterThan(200);
      List<String> mismatches = new ArrayList<>();
      for (Map<String, Object> row : columns) {
        String table = (String) row.get("t");
        Set<String> rt = LearningSchema.RUNTIME_PRIVILEGES.get(table);
        Set<String> bf = LearningSchema.BACKFILL_PRIVILEGES.get(table);
        String col = table + "." + row.get("col");
        if ((Boolean) row.get("rs") != rt.contains("SELECT")) mismatches.add("runtime SELECT " + col);
        if ((Boolean) row.get("ri") != rt.contains("INSERT")) mismatches.add("runtime INSERT " + col);
        if ((Boolean) row.get("ru") != rt.contains("UPDATE")) mismatches.add("runtime UPDATE " + col);
        if ((Boolean) row.get("rr")) mismatches.add("runtime REFERENCES " + col);
        if ((Boolean) row.get("bs") != bf.contains("SELECT")) mismatches.add("backfill SELECT " + col);
        if ((Boolean) row.get("bi") != bf.contains("INSERT")) mismatches.add("backfill INSERT " + col);
        if ((Boolean) row.get("bu") != bf.contains("UPDATE")) mismatches.add("backfill UPDATE " + col);
        if ((Boolean) row.get("br")) mismatches.add("backfill REFERENCES " + col);
      }
      assertThat(mismatches).isEmpty();
    }
  }

  @Test
  void eachRoleExecutesExactlyItsListedWritePathsAndNobodyElseExecutesAny() {
    try (LearningProvisioning p = LearningProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      List<String> functions =
          owner.sql("SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'learning' ORDER BY 1")
              .query(String.class)
              .list();
      assertThat(LearningSchema.RUNTIME_FUNCTIONS).hasSize(7);
      assertThat(LearningSchema.RUNTIME_FUNCTIONS)
          .as("D-W7-F-incident-2: the consumer-level incident write path")
          .contains("learning.learning_shadow_record_consumer_incident(text, text, uuid, bigint, text, text, text)");
      assertThat(LearningSchema.BACKFILL_FUNCTIONS)
          .as("the backfill never claims a cursor nor records a receipt, hold, incident or parity report")
          .noneMatch(f -> f.contains("record_") || f.contains("claim_cursor") || f.contains("require_settled") || f.contains("reject_mutation"));
      for (String listed : concat(LearningSchema.RUNTIME_FUNCTIONS, LearningSchema.BACKFILL_FUNCTIONS)) {
        assertThat(owner.sql("SELECT to_regprocedure(?) IS NOT NULL").param(listed).query(Boolean.class).single()).as("%s exists", listed).isTrue();
      }
      // the trigger function and the settled helper exist and are executable by nobody (neither is listed)
      assertThat(functions).contains("learning.learning_reject_mutation()", "learning.learning_shadow_require_settled(uuid,text)");
      for (String function : functions) {
        boolean runtimeExpected = listedAs(owner, LearningSchema.RUNTIME_FUNCTIONS, function);
        boolean backfillExpected = listedAs(owner, LearningSchema.BACKFILL_FUNCTIONS, function);
        assertThat(owner.sql("SELECT has_function_privilege(?, ?::regprocedure, 'EXECUTE')").params(RT, function).query(Boolean.class).single())
            .as("runtime EXECUTE %s", function)
            .isEqualTo(runtimeExpected);
        assertThat(owner.sql("SELECT has_function_privilege(?, ?::regprocedure, 'EXECUTE')").params(BF, function).query(Boolean.class).single())
            .as("backfill EXECUTE %s", function)
            .isEqualTo(backfillExpected);
        assertThat(owner.sql("SELECT has_function_privilege('public', ?::regprocedure, 'EXECUTE')").param(function).query(Boolean.class).single())
            .as("PUBLIC EXECUTE %s", function)
            .isFalse();
      }
    }
  }

  private static boolean listedAs(JdbcClient owner, List<String> listed, String function) {
    return listed.stream().anyMatch(f -> owner.sql("SELECT to_regprocedure(?)::text = ?").params(f, function).query(Boolean.class).single());
  }

  private static List<String> concat(List<String> a, List<String> b) {
    List<String> all = new ArrayList<>(a);
    all.addAll(b);
    return all;
  }

  @Test
  void neitherRoleHasAnyGrantOutsideItsOwnSchemaNorCanItCreateObjects() {
    try (LearningProvisioning p = LearningProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      for (String role : List.of(RT, BF)) {
        assertThat(owner.sql("SELECT count(*)::int FROM information_schema.role_table_grants WHERE grantee = ? AND table_schema <> 'learning'")
                .param(role)
                .query(Integer.class)
                .single())
            .as("%s has no table grant outside learning", role)
            .isZero();
        assertThat(
                owner.sql(
                        "SELECT count(*)::int FROM pg_namespace WHERE nspname NOT IN ('learning', 'public', 'pg_catalog', 'information_schema')"
                            + " AND nspname NOT LIKE 'pg_toast%' AND nspname NOT LIKE 'pg_temp%' AND has_schema_privilege(?, oid, 'USAGE')")
                    .param(role)
                    .query(Integer.class)
                    .single())
            .as("%s has USAGE on no sibling context schema", role)
            .isZero();
        assertThat(owner.sql("SELECT has_schema_privilege(?, 'learning', 'USAGE')").param(role).query(Boolean.class).single()).isTrue();
        assertThat(owner.sql("SELECT has_schema_privilege(?, 'learning', 'CREATE')").param(role).query(Boolean.class).single()).isFalse();
      }
    }
  }

  // ---- behaviour ------------------------------------------------------------------------------------------------

  @Test
  void theRuntimeRoleWritesEvidenceAndStateButNeverRewritesEvidenceNorTouchesShadowTablesDirectly() {
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient owner = p.owner();
      JdbcClient app = runtime.jdbc();
      Fixtures.seedParents(owner);

      for (String table : List.of("learning_evidence", "glk_contributor", "sr_merge_contributor", "learning_unmapped")) {
        assertThatCode(() -> Fixtures.insert(app, table)).as("runtime INSERT %s", table).doesNotThrowAnyException();
      }
      for (String table : LearningSchema.RUNTIME_MUTABLE_TABLES) {
        assertThatCode(() -> Fixtures.insert(app, table)).as("runtime INSERT %s", table).doesNotThrowAnyException();
        String column = Fixtures.defaults(table).keySet().iterator().next();
        assertThatCode(() -> app.sql("UPDATE learning." + table + " SET " + column + " = " + column).update()).as("runtime UPDATE %s", table).doesNotThrowAnyException();
        assertThatCode(() -> app.sql("DELETE FROM learning." + table).update()).as("runtime DELETE %s", table).doesNotThrowAnyException();
      }

      List<String> forbidden = new ArrayList<>();
      for (String table : LearningSchema.APPEND_ONLY_TABLES) {
        String column = Fixtures.defaults(table).keySet().iterator().next();
        forbidden.add("UPDATE learning." + table + " SET " + column + " = " + column);
        forbidden.add("DELETE FROM learning." + table);
      }
      for (String table : List.of("learning_apply_cursor", "learning_shadow_receipt", "learning_parity_incident", "learning_parity_report",
          "learning_consumer_incident", "learning_backfill_run", "learning_backfill_checkpoint")) {
        forbidden.add(Fixtures.insertSql(table, table.equals("learning_apply_cursor") ? Map.of("consumer_name", "'other-consumer'") : Map.of()));
        String column = Fixtures.defaults(table).keySet().iterator().next();
        forbidden.add("UPDATE learning." + table + " SET " + column + " = " + column);
      }
      for (String table : LearningSchema.TABLES) {
        forbidden.add("TRUNCATE learning." + table);
      }
      forbidden.add("CREATE TABLE learning.ddl_probe (id int)");
      forbidden.add("ALTER TABLE learning.learning_evidence ADD COLUMN ddl_probe int");
      forbidden.add("DROP TABLE learning.learning_parity_report");
      forbidden.add("SELECT learning.learning_shadow_require_settled('" + Fixtures.USER + "'::uuid, 'x')");
      List<String> notDenied = new ArrayList<>();
      for (String statement : forbidden) {
        String state = deniedState(() -> app.sql(statement).query().listOfRows());
        if (!PERMISSION_DENIED.equals(state) && !"42501".equals(state)) {
          notDenied.add(statement + " -> " + state);
        }
      }
      assertThat(notDenied).as("runtime statements refused by PRIVILEGE (not by a trigger or a CHECK)").isEmpty();
    }
  }

  @Test
  void theRuntimeRoleDrivesTheShadowStateOnlyThroughTheWritePaths() {
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient owner = p.owner();
      JdbcClient app = runtime.jdbc();
      Fixtures.insert(owner, "learning_backfill_run", Map.of("run_key", "'run-a'"));
      Fixtures.insert(owner, "learning_backfill_checkpoint", Map.of("run_key", "'run-a'", "user_id", "'" + Fixtures.USER + "'::uuid", "status",
          "'completed'", "completed_at", "now()"));
      String user = Fixtures.USER.toString();
      assertThat(app.sql("SELECT status FROM learning.learning_shadow_open_cursor(?, ?::uuid)").params(Fixtures.CONSUMER, user).query(String.class).single())
          .isEqualTo("OPEN");
      assertThat(app.sql("SELECT learning.learning_shadow_record_applied(?, ?::uuid, 1, gen_random_uuid(), 'sr.review.recorded', repeat('f', 64),"
                  + " '{}'::text[], now())")
              .params(Fixtures.CONSUMER, user)
              .query(Long.class)
              .single())
          .isEqualTo(1L);
      assertThat(app.sql("SELECT learning.learning_shadow_record_hold(?, ?::uuid)").params(Fixtures.CONSUMER, user).query(Integer.class).single()).isEqualTo(1);
      assertThatCode(() -> app.sql("SELECT learning.learning_shadow_record_incident(?, ?::uuid, 'SEQUENCE_GAP', 3, NULL, NULL, 'held', '{}', NULL)")
              .params(Fixtures.CONSUMER, user)
              .query()
              .singleRow())
          .doesNotThrowAnyException();
      assertThatCode(() -> app.sql("SELECT learning.learning_record_parity_report('NO_COMPARABLE_LEARNERS', 0, 1, 0, '{}'::jsonb, NULL)").query().singleRow())
          .doesNotThrowAnyException();
      assertThat(app.sql("SELECT status FROM learning.learning_apply_cursor").query(String.class).single()).isEqualTo("HALTED");
      assertThat(app.sql("SELECT count(*)::int FROM learning.learning_shadow_receipt").query(Integer.class).single()).isEqualTo(1);
      // D-W7-F-incident-2: an invalid envelope naming no learner, through its own write path (no cursor involved)
      String consumerIncident = "SELECT learning.learning_shadow_record_consumer_incident(?, 'INVALID_ENVELOPE', ?::uuid, 5, NULL, 'no learner', NULL)";
      String backboneRow = "99999999-0000-4000-8000-000000000001";
      String id = app.sql(consumerIncident).params(Fixtures.CONSUMER, backboneRow).query(String.class).single();
      assertThat(app.sql(consumerIncident).params(Fixtures.CONSUMER, backboneRow).query(String.class).single()).isEqualTo(id);
      assertThat(app.sql("SELECT count(*)::int FROM learning.learning_consumer_incident").query(Integer.class).single()).isEqualTo(1);
    }
  }

  @Test
  void theBackfillRoleImportsAndRebaselinesStateButNeverRewritesEvidenceAndNeverReachesTheShadow() {
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      JdbcClient owner = p.owner();
      JdbcClient bf = backfill.jdbc();
      Fixtures.insert(owner, "sr_merge_audit", Map.of("audit_id", "'" + Fixtures.AUDIT + "'::uuid"));
      for (String table : LearningSchema.TABLES) {
        if (LearningSchema.SHADOW_TABLES.contains(table) || table.equals("learning_backfill_checkpoint")) {
          continue;
        }
        assertThatCode(() -> Fixtures.insert(bf, table, table.equals("learning_backfill_run") ? Map.of("run_key", "'" + Fixtures.RUN + "'") : Map.of()))
            .as("backfill INSERT %s", table)
            .doesNotThrowAnyException();
      }
      assertThatCode(() -> Fixtures.insert(bf, "learning_backfill_checkpoint")).doesNotThrowAnyException();
      assertThatCode(() -> bf.sql("UPDATE learning.learning_backfill_checkpoint SET status = 'completed', completed_at = now()").update())
          .as("the checkpoint advances")
          .doesNotThrowAnyException();
      assertThatCode(() -> bf.sql("UPDATE learning.learning_backfill_run SET status = 'completed', completed_at = now()").update()).doesNotThrowAnyException();
      // upsert + per-user re-baseline (W7-E, C24): the mutable state is updated and replaced by the backfill role
      for (String table : LearningSchema.RUNTIME_MUTABLE_TABLES) {
        String column = Fixtures.defaults(table).keySet().iterator().next();
        assertThatCode(() -> bf.sql("UPDATE learning." + table + " SET " + column + " = " + column).update()).as("backfill UPDATE %s", table).doesNotThrowAnyException();
        assertThatCode(() -> bf.sql("DELETE FROM learning." + table).update()).as("backfill DELETE %s", table).doesNotThrowAnyException();
        assertThatCode(() -> Fixtures.insert(bf, table)).as("backfill re-INSERT %s", table).doesNotThrowAnyException();
      }

      List<String> forbidden = new ArrayList<>();
      for (String table : LearningSchema.TABLES) {
        if (LearningSchema.BACKFILL_TABLES.contains(table) || LearningSchema.RUNTIME_MUTABLE_TABLES.contains(table)) {
          continue;
        }
        String column = Fixtures.defaults(table).keySet().iterator().next();
        forbidden.add("UPDATE learning." + table + " SET " + column + " = " + column);
        forbidden.add("DELETE FROM learning." + table);
      }
      for (String table : LearningSchema.SHADOW_TABLES) {
        forbidden.add("SELECT count(*) FROM learning." + table);
      }
      if (!LearningSchema.BACKFILL_FUNCTIONS.contains("learning.learning_shadow_open_cursor(text, uuid)")) {
        forbidden.add("SELECT * FROM learning.learning_shadow_open_cursor('" + Fixtures.CONSUMER + "', '" + Fixtures.USER + "'::uuid)");
      }
      forbidden.add("SELECT learning.learning_record_parity_report('CLEAN', 1, 0, 0, '{}'::jsonb, NULL)");
      forbidden.add("SELECT learning.learning_shadow_record_consumer_incident('" + Fixtures.CONSUMER
          + "', 'INVALID_ENVELOPE', gen_random_uuid(), 1, NULL, 'x', NULL)");
      forbidden.add("SELECT learning.learning_shadow_record_hold('" + Fixtures.CONSUMER + "', '" + Fixtures.USER + "'::uuid)");
      forbidden.add("SELECT learning.learning_shadow_require_settled('" + Fixtures.USER + "'::uuid, 'x')");
      forbidden.add("TRUNCATE learning.legacy_sr_item");
      forbidden.add("TRUNCATE learning.learning_backfill_checkpoint");
      forbidden.add("CREATE TABLE learning.ddl_probe (id int)");
      List<String> notDenied = new ArrayList<>();
      for (String statement : forbidden) {
        String state = deniedState(() -> bf.sql(statement).query().listOfRows());
        if (!PERMISSION_DENIED.equals(state)) {
          notDenied.add(statement + " -> " + state);
        }
      }
      assertThat(notDenied).as("backfill statements refused by PRIVILEGE").isEmpty();
    }
  }

  // ---- the startup guard -----------------------------------------------------------------------------------------

  @Test
  void theGuardPassesEachRoleAtItsOwnBoundaryAndFailsItAtTheOther() {
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      assertThatCode(() -> new LearningRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce()).doesNotThrowAnyException();
      assertThatCode(() -> new LearningRuntimePrivilegeGuard(backfill, TestLoggers.noop(), Boundary.BACKFILL).enforce()).doesNotThrowAnyException();
      assertThatThrownBy(() -> new LearningRuntimePrivilegeGuard(backfill, TestLoggers.noop(), Boundary.RUNTIME).enforce())
          .isInstanceOf(PlatformConfigurationException.class)
          .hasMessageContaining("runtime role does not match");
      assertThatThrownBy(() -> new LearningRuntimePrivilegeGuard(runtime, TestLoggers.noop(), Boundary.BACKFILL).enforce())
          .isInstanceOf(PlatformConfigurationException.class)
          .hasMessageContaining("backfill role does not match");
    }
  }

  @Test
  void theGuardFailsClosedOnAnyExtraGrant() {
    List<String> widenings =
        List.of(
            "GRANT UPDATE ON learning.learning_evidence TO %s",
            "GRANT DELETE ON learning.glk_contributor TO %s",
            "GRANT UPDATE (detail) ON learning.learning_parity_incident TO %s",
            "GRANT INSERT ON learning.learning_shadow_receipt TO %s",
            "GRANT INSERT ON learning.learning_consumer_incident TO %s",
            "GRANT TRUNCATE ON learning.legacy_sr_item TO %s",
            "GRANT EXECUTE ON FUNCTION learning.learning_shadow_require_settled(uuid, text) TO %s",
            "GRANT CREATE ON SCHEMA learning TO %s",
            "GRANT SELECT ON flyway_schema_history TO %s");
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      for (String widening : widenings) {
        for (Boundary boundary : Boundary.values()) {
          String role = boundary == Boundary.RUNTIME ? RT : BF;
          ContextBoundDataSource ds = boundary == Boundary.RUNTIME ? runtime : backfill;
          String grant = String.format(widening, role);
          p.owner().sql(grant).update();
          assertThatThrownBy(() -> new LearningRuntimePrivilegeGuard(ds, TestLoggers.noop(), boundary).enforce())
              .as("%s after: %s", boundary, grant)
              .isInstanceOf(PlatformConfigurationException.class);
          p.owner().sql(grant.replaceFirst("^GRANT", "REVOKE").replace(" TO " + role, " FROM " + role)).update();
          assertThatCode(() -> new LearningRuntimePrivilegeGuard(ds, TestLoggers.noop(), boundary).enforce())
              .as("%s passes again once the widening is revoked: %s", boundary, grant)
              .doesNotThrowAnyException();
        }
      }
    }
  }

  @Test
  void theGuardFailsClosedOnAMissingGrantAndOnAMissingSchema() {
    try (LearningProvisioning p = LearningProvisioning.migrated()) {
      p.owner().sql("REVOKE INSERT ON learning.learning_evidence FROM " + RT).update();
      p.owner().sql("REVOKE EXECUTE ON FUNCTION learning.learning_shadow_record_hold(text, uuid) FROM " + RT).update();
      try (ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
        assertThatThrownBy(() -> new LearningRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce()).isInstanceOf(PlatformConfigurationException.class);
      }
    }
    try (LearningProvisioning p = LearningProvisioning.migratedWithoutContextRoles()) {
      assertThat(p.owner().sql("SELECT count(*)::int FROM information_schema.role_table_grants WHERE table_schema = 'learning' AND grantee IN (?, ?)")
              .params(RT, BF)
              .query(Integer.class)
              .single())
          .as("without the roles the grant block is a safe no-op")
          .isZero();
    }
  }
}
