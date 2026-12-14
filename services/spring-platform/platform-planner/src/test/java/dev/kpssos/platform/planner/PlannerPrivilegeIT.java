package dev.kpssos.platform.planner;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import dev.kpssos.platform.planner.PlannerProvisioning.Fixtures;
import dev.kpssos.platform.planner.PlannerRuntimePrivilegeGuard.Boundary;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the migration / runtime PRIVILEGE seam (§M28 / §M9.6 R3) of both Planner roles
 * (WAVE8_EXECUTION_BRIEF §4 W8-A). The matrix is asserted from the catalog (every table x every privilege, every column,
 * every function) and behaviourally (real statements succeed or are refused with "permission denied"). The runtime role
 * holds function EXECUTE only on the cursor / receipt / incident / report write paths and no raw write on those tables;
 * the backfill role holds import grants only and never reaches the post-seal log, the shadow tables or any function;
 * neither role has USAGE on any other schema. The matrix and both function lists are read from {@link PlannerSchema}; the
 * invariants that must never move are pinned here.
 */
class PlannerPrivilegeIT {

  private static final List<String> TABLE_PRIVILEGES = List.of("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER");
  private static final String RT = PlannerProvisioning.RUNTIME_ROLE;
  private static final String BF = PlannerProvisioning.BACKFILL_ROLE;
  private static final String PERMISSION_DENIED = "42501";

  private static String deniedState(Runnable statement) {
    try {
      statement.run();
      return "OK";
    } catch (RuntimeException e) {
      return PlannerProvisioning.sqlState(e);
    }
  }

  // ---- the catalog matrix --------------------------------------------------------------------------------------

  @Test
  void bothRolesHoldExactlyTheV020TablePrivilegeMatrix() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      List<String> mismatches = new ArrayList<>();
      for (String table : PlannerSchema.TABLES) {
        for (String privilege : TABLE_PRIVILEGES) {
          for (Map.Entry<String, Set<String>> role :
              Map.of(RT, PlannerSchema.RUNTIME_PRIVILEGES.get(table), BF, PlannerSchema.BACKFILL_PRIVILEGES.get(table)).entrySet()) {
            boolean actual =
                owner.sql("SELECT has_table_privilege(?, ?::regclass, ?)").params(role.getKey(), "planner." + table, privilege).query(Boolean.class).single();
            if (actual != role.getValue().contains(privilege)) {
              mismatches.add(role.getKey() + " " + privilege + " " + table + " = " + actual);
            }
          }
        }
      }
      assertThat(mismatches).isEmpty();
      // the brief's headline facts, read from the same matrix
      for (String table : PlannerSchema.TABLES) {
        assertThat(PlannerSchema.RUNTIME_PRIVILEGES.get(table)).as("no runtime DELETE / TRUNCATE on %s", table).doesNotContain("DELETE", "TRUNCATE");
        assertThat(PlannerSchema.BACKFILL_PRIVILEGES.get(table)).as("no backfill DELETE / TRUNCATE on %s", table).doesNotContain("DELETE", "TRUNCATE");
      }
      for (String table : PlannerSchema.APPEND_ONLY_TABLES) {
        assertThat(PlannerSchema.RUNTIME_PRIVILEGES.get(table)).as("no runtime UPDATE on %s", table).doesNotContain("UPDATE");
        assertThat(PlannerSchema.BACKFILL_PRIVILEGES.get(table)).as("no backfill UPDATE on %s", table).doesNotContain("UPDATE");
      }
      for (String table : PlannerSchema.SHADOW_TABLES) {
        assertThat(PlannerSchema.RUNTIME_PRIVILEGES.get(table)).as("no raw write on %s", table).containsExactly("SELECT");
        assertThat(PlannerSchema.BACKFILL_PRIVILEGES.get(table)).as("the backfill never reaches %s", table).isEmpty();
      }
      assertThat(PlannerSchema.BACKFILL_PRIVILEGES.get("planner_post_seal_change"))
          .as("a re-baseline logs a post-seal change it overwrites (T7); the writer rule keeps it to MIGRATION_BASELINE rows")
          .containsExactlyInAnyOrder("SELECT", "INSERT");
      assertThat(PlannerSchema.BACKFILL_PRIVILEGES.get("planner_sealed_day")).containsExactlyInAnyOrder("SELECT", "INSERT");
      for (String table : PlannerSchema.BACKFILL_TABLES) {
        assertThat(PlannerSchema.RUNTIME_PRIVILEGES.get(table)).as("the runtime only reads %s", table).containsExactly("SELECT");
      }
    }
  }

  @Test
  void noColumnLevelGrantWidensTheTableMatrix() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated()) {
      List<Map<String, Object>> columns =
          p.owner()
              .sql(
                  "SELECT c.relname AS t, a.attname AS col,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'SELECT') AS rs, has_column_privilege(?, c.oid, a.attnum, 'INSERT') AS ri,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'UPDATE') AS ru, has_column_privilege(?, c.oid, a.attnum, 'REFERENCES') AS rr,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'SELECT') AS bs, has_column_privilege(?, c.oid, a.attnum, 'INSERT') AS bi,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'UPDATE') AS bu, has_column_privilege(?, c.oid, a.attnum, 'REFERENCES') AS br"
                      + " FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace"
                      + " WHERE n.nspname = 'planner' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped")
              .params(RT, RT, RT, RT, BF, BF, BF, BF)
              .query()
              .listOfRows();
      assertThat(columns).hasSizeGreaterThan(100);
      List<String> mismatches = new ArrayList<>();
      for (Map<String, Object> row : columns) {
        String table = (String) row.get("t");
        Set<String> rt = PlannerSchema.RUNTIME_PRIVILEGES.get(table);
        Set<String> bf = PlannerSchema.BACKFILL_PRIVILEGES.get(table);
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
  void theAppRoleExecutesOnlyTheCursorReceiptIncidentAndReportPathsAndTheBackfillRoleNone() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      List<String> functions =
          owner.sql("SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'planner' ORDER BY 1")
              .query(String.class)
              .list();
      assertThat(PlannerSchema.RUNTIME_FUNCTIONS).hasSize(6);
      assertThat(PlannerSchema.RUNTIME_FUNCTIONS)
          .as("cursor / receipt / incident / report only")
          .allMatch(f -> f.contains("_cursor(") || f.contains("record_applied(") || f.contains("record_hold(") || f.contains("record_incident(")
              || f.contains("record_parity_report("));
      assertThat(PlannerSchema.BACKFILL_FUNCTIONS).as("the backfill executes no function").isEmpty();
      for (String listed : PlannerSchema.RUNTIME_FUNCTIONS) {
        assertThat(owner.sql("SELECT to_regprocedure(?) IS NOT NULL").param(listed).query(Boolean.class).single()).as("%s exists", listed).isTrue();
      }
      // the two trigger functions and the settled helper exist and are executable by nobody (none is listed)
      assertThat(functions).contains("planner.planner_reject_mutation()", "planner.planner_post_seal_change_writer_rule()",
          "planner.planner_shadow_require_settled(uuid,text)");
      assertThat(functions).hasSize(PlannerSchema.RUNTIME_FUNCTIONS.size() + 3);
      for (String function : functions) {
        boolean runtimeExpected = PlannerSchema.RUNTIME_FUNCTIONS.stream()
            .anyMatch(f -> owner.sql("SELECT to_regprocedure(?)::text = ?").params(f, function).query(Boolean.class).single());
        assertThat(owner.sql("SELECT has_function_privilege(?, ?::regprocedure, 'EXECUTE')").params(RT, function).query(Boolean.class).single())
            .as("runtime EXECUTE %s", function)
            .isEqualTo(runtimeExpected);
        assertThat(owner.sql("SELECT has_function_privilege(?, ?::regprocedure, 'EXECUTE')").params(BF, function).query(Boolean.class).single())
            .as("backfill EXECUTE %s", function)
            .isFalse();
        assertThat(owner.sql("SELECT has_function_privilege('public', ?::regprocedure, 'EXECUTE')").param(function).query(Boolean.class).single())
            .as("PUBLIC EXECUTE %s", function)
            .isFalse();
      }
    }
  }

  @Test
  void neitherRoleHasUsageOnAnyOtherSchemaNorCanItCreateObjects() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      for (String role : List.of(RT, BF)) {
        assertThat(owner.sql("SELECT count(*)::int FROM information_schema.role_table_grants WHERE grantee = ? AND table_schema <> 'planner'")
                .param(role)
                .query(Integer.class)
                .single())
            .as("%s has no table grant outside planner", role)
            .isZero();
        assertThat(
                owner.sql(
                        "SELECT count(*)::int FROM pg_namespace WHERE nspname NOT IN ('planner', 'public', 'pg_catalog', 'information_schema')"
                            + " AND nspname NOT LIKE 'pg_toast%' AND nspname NOT LIKE 'pg_temp%' AND has_schema_privilege(?, oid, 'USAGE')")
                    .param(role)
                    .query(Integer.class)
                    .single())
            .as("%s has USAGE on no sibling context schema (learning, preparation, curriculum, ...)", role)
            .isZero();
        assertThat(owner.sql("SELECT has_schema_privilege(?, 'learning', 'USAGE')").param(role).query(Boolean.class).single()).isFalse();
        assertThat(owner.sql("SELECT has_schema_privilege(?, 'planner', 'USAGE')").param(role).query(Boolean.class).single()).isTrue();
        assertThat(owner.sql("SELECT has_schema_privilege(?, 'planner', 'CREATE')").param(role).query(Boolean.class).single()).isFalse();
      }
    }
  }

  // ---- behaviour ------------------------------------------------------------------------------------------------

  @Test
  void theRuntimeRoleUpsertsMirrorsAndAppendsRecordsButNeverRewritesThemNorTouchesShadowTablesDirectly() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient owner = p.owner();
      JdbcClient app = runtime.jdbc();
      Fixtures.seedParents(owner);

      for (String table : List.of("planner_sealed_day", "planner_post_seal_change", "planner_unmapped")) {
        assertThatCode(() -> Fixtures.insert(app, table)).as("runtime INSERT %s", table).doesNotThrowAnyException();
      }
      for (String table : PlannerSchema.MIRROR_TABLES) {
        assertThatCode(() -> Fixtures.insert(app, table)).as("runtime INSERT %s", table).doesNotThrowAnyException();
        String column = Fixtures.defaults(table).keySet().iterator().next();
        assertThatCode(() -> app.sql("UPDATE planner." + table + " SET " + column + " = " + column).update()).as("runtime UPDATE %s", table).doesNotThrowAnyException();
      }

      List<String> forbidden = new ArrayList<>();
      for (String table : PlannerSchema.MIRROR_TABLES) {
        forbidden.add("DELETE FROM planner." + table);
      }
      for (String table : PlannerSchema.APPEND_ONLY_TABLES) {
        String column = Fixtures.defaults(table).keySet().iterator().next();
        forbidden.add("UPDATE planner." + table + " SET " + column + " = " + column);
        forbidden.add("DELETE FROM planner." + table);
      }
      for (String table : List.of("planner_apply_cursor", "planner_shadow_receipt", "planner_parity_incident", "planner_parity_report",
          "planner_backfill_run", "planner_backfill_checkpoint")) {
        forbidden.add(Fixtures.insertSql(table, table.equals("planner_apply_cursor") ? Map.of("consumer_name", "'other-consumer'")
            : table.equals("planner_shadow_receipt") ? Map.of("stream_position", "2") : Map.of()));
        String column = Fixtures.defaults(table).keySet().iterator().next();
        forbidden.add("UPDATE planner." + table + " SET " + column + " = " + column);
      }
      for (String table : PlannerSchema.TABLES) {
        forbidden.add("TRUNCATE planner." + table);
      }
      forbidden.add("CREATE TABLE planner.ddl_probe (id int)");
      forbidden.add("ALTER TABLE planner.planner_task ADD COLUMN ddl_probe int");
      forbidden.add("DROP TABLE planner.planner_parity_report");
      forbidden.add("SELECT planner.planner_shadow_require_settled('" + Fixtures.USER + "'::uuid, 'x')");
      List<String> notDenied = new ArrayList<>();
      for (String statement : forbidden) {
        String state = deniedState(() -> app.sql(statement).query().listOfRows());
        if (!PERMISSION_DENIED.equals(state)) {
          notDenied.add(statement + " -> " + state);
        }
      }
      assertThat(notDenied).as("runtime statements refused by PRIVILEGE (not by a trigger or a CHECK)").isEmpty();

      // the post-seal writer rule: the runtime appends LIVE_TAIL fact rows only, never a backfill (rebaselined) row
      assertThat(deniedState(() -> app.sql(Fixtures.insertSql("planner_post_seal_change",
              Map.of("origin", "'MIGRATION_BASELINE'", "migrated_at", "now()", "cause", "'rebaselined'"))).query().listOfRows()))
          .as("runtime INSERT of a MIGRATION_BASELINE post-seal row")
          .isEqualTo(PERMISSION_DENIED);
    }
  }

  @Test
  void theRuntimeRoleDrivesTheShadowStateOnlyThroughTheWritePaths() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient owner = p.owner();
      JdbcClient app = runtime.jdbc();
      Fixtures.insert(owner, "planner_backfill_run", Map.of("run_key", "'run-a'"));
      Fixtures.insert(owner, "planner_backfill_checkpoint", Map.of("run_key", "'run-a'", "user_id", "'" + Fixtures.USER + "'::uuid", "status",
          "'completed'", "completed_at", "now()"));
      String user = Fixtures.USER.toString();
      assertThat(app.sql("SELECT status FROM planner.planner_shadow_open_cursor(?, ?::uuid)").params(Fixtures.CONSUMER, user).query(String.class).single())
          .isEqualTo("OPEN");
      assertThat(app.sql("SELECT planner.planner_shadow_record_applied(?, ?::uuid, 1, gen_random_uuid(), 'planner.program-day.state.changed',"
                  + " repeat('f', 64), now())")
              .params(Fixtures.CONSUMER, user)
              .query(Long.class)
              .single())
          .isEqualTo(1L);
      assertThat(app.sql("SELECT planner.planner_shadow_record_hold(?, ?::uuid)").params(Fixtures.CONSUMER, user).query(Integer.class).single()).isEqualTo(1);
      assertThatCode(() -> app.sql("SELECT planner.planner_shadow_record_incident(?, ?::uuid, 'SEQUENCE_GAP', 3, NULL, NULL, 'held', '{}', NULL)")
              .params(Fixtures.CONSUMER, user)
              .query()
              .singleRow())
          .doesNotThrowAnyException();
      assertThatCode(() -> app.sql("SELECT planner.planner_record_parity_report('NO_COMPARABLE_LEARNERS', 0, 1, 0, '{}'::jsonb, NULL)").query().singleRow())
          .doesNotThrowAnyException();
      assertThat(app.sql("SELECT status FROM planner.planner_apply_cursor").query(String.class).single()).isEqualTo("HALTED");
      assertThat(app.sql("SELECT count(*)::int FROM planner.planner_shadow_receipt").query(Integer.class).single()).isEqualTo(1);
    }
  }

  @Test
  void theBackfillRoleHasImportGrantsOnlyLogsOnlyRebaselinedPostSealRowsAndNeverReachesTheShadowOrAnyFunction() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      JdbcClient bf = backfill.jdbc();
      for (String table : List.of("planner_program_day", "planner_task", "planner_sealed_day", "planner_unmapped")) {
        assertThatCode(() -> Fixtures.insert(bf, table)).as("backfill INSERT %s", table).doesNotThrowAnyException();
      }
      assertThatCode(() -> Fixtures.insert(bf, "planner_backfill_run", Map.of("run_key", "'" + Fixtures.RUN + "'"))).doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(bf, "planner_backfill_checkpoint")).doesNotThrowAnyException();
      assertThatCode(() -> bf.sql("UPDATE planner.planner_backfill_checkpoint SET status = 'completed', completed_at = now()").update())
          .as("the checkpoint advances")
          .doesNotThrowAnyException();
      assertThatCode(() -> bf.sql("UPDATE planner.planner_backfill_run SET status = 'completed', completed_at = now()").update()).doesNotThrowAnyException();
      for (String table : PlannerSchema.MIRROR_TABLES) {
        String column = Fixtures.defaults(table).keySet().iterator().next();
        assertThatCode(() -> bf.sql("UPDATE planner." + table + " SET " + column + " = " + column).update()).as("backfill UPDATE %s", table)
            .doesNotThrowAnyException();
      }

      List<String> forbidden = new ArrayList<>();
      for (String table : PlannerSchema.MIRROR_TABLES) {
        forbidden.add("DELETE FROM planner." + table);
      }
      for (String table : List.of("planner_sealed_day", "planner_unmapped")) {
        String column = Fixtures.defaults(table).keySet().iterator().next();
        forbidden.add("UPDATE planner." + table + " SET " + column + " = " + column);
        forbidden.add("DELETE FROM planner." + table);
      }
      // the post-seal writer rule: the backfill appends a MIGRATION_BASELINE 'rebaselined' row, never a fact (LIVE_TAIL) row
      assertThatCode(() -> Fixtures.insert(bf, "planner_post_seal_change",
              Map.of("origin", "'MIGRATION_BASELINE'", "migrated_at", "now()", "cause", "'rebaselined'")))
          .as("backfill INSERT of a rebaselined post-seal row")
          .doesNotThrowAnyException();
      assertThat(bf.sql("SELECT count(*)::int FROM planner.planner_post_seal_change").query(Integer.class).single()).isEqualTo(1);
      forbidden.add(Fixtures.insertSql("planner_post_seal_change", Map.of())); // a LIVE_TAIL row: the writer rule (42501)
      String postSealColumn = Fixtures.defaults("planner_post_seal_change").keySet().iterator().next();
      forbidden.add("UPDATE planner.planner_post_seal_change SET " + postSealColumn + " = " + postSealColumn);
      forbidden.add("DELETE FROM planner.planner_post_seal_change");
      for (String table : PlannerSchema.SHADOW_TABLES) {
        forbidden.add("SELECT count(*) FROM planner." + table);
      }
      forbidden.add("SELECT * FROM planner.planner_shadow_open_cursor('" + Fixtures.CONSUMER + "', '" + Fixtures.USER + "'::uuid)");
      forbidden.add("SELECT planner.planner_record_parity_report('CLEAN', 1, 0, 0, '{}'::jsonb, NULL)");
      forbidden.add("SELECT planner.planner_shadow_record_hold('" + Fixtures.CONSUMER + "', '" + Fixtures.USER + "'::uuid)");
      forbidden.add("SELECT planner.planner_shadow_require_settled('" + Fixtures.USER + "'::uuid, 'x')");
      forbidden.add("TRUNCATE planner.planner_task");
      forbidden.add("TRUNCATE planner.planner_backfill_checkpoint");
      forbidden.add("CREATE TABLE planner.ddl_probe (id int)");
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
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      assertThatCode(() -> new PlannerRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce()).doesNotThrowAnyException();
      assertThatCode(() -> new PlannerRuntimePrivilegeGuard(backfill, TestLoggers.noop(), Boundary.BACKFILL).enforce()).doesNotThrowAnyException();
      assertThatThrownBy(() -> new PlannerRuntimePrivilegeGuard(backfill, TestLoggers.noop(), Boundary.RUNTIME).enforce())
          .isInstanceOf(PlatformConfigurationException.class)
          .hasMessageContaining("runtime role does not match");
      assertThatThrownBy(() -> new PlannerRuntimePrivilegeGuard(runtime, TestLoggers.noop(), Boundary.BACKFILL).enforce())
          .isInstanceOf(PlatformConfigurationException.class)
          .hasMessageContaining("backfill role does not match");
    }
  }

  @Test
  void theGuardFailsClosedOnAnyExtraGrant() {
    List<String> widenings =
        List.of(
            "GRANT DELETE ON planner.planner_task TO %s",
            "GRANT UPDATE ON planner.planner_sealed_day TO %s",
            "GRANT UPDATE (detail) ON planner.planner_parity_incident TO %s",
            "GRANT INSERT ON planner.planner_shadow_receipt TO %s",
            "GRANT TRUNCATE ON planner.planner_program_day TO %s",
            "GRANT EXECUTE ON FUNCTION planner.planner_shadow_require_settled(uuid, text) TO %s",
            "GRANT CREATE ON SCHEMA planner TO %s",
            "GRANT USAGE ON SCHEMA learning TO %s",
            "GRANT SELECT ON flyway_schema_history TO %s");
    try (PlannerProvisioning p = PlannerProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      for (String widening : widenings) {
        for (Boundary boundary : Boundary.values()) {
          String role = boundary == Boundary.RUNTIME ? RT : BF;
          ContextBoundDataSource ds = boundary == Boundary.RUNTIME ? runtime : backfill;
          String grant = String.format(widening, role);
          p.owner().sql(grant).update();
          assertThatThrownBy(() -> new PlannerRuntimePrivilegeGuard(ds, TestLoggers.noop(), boundary).enforce())
              .as("%s after: %s", boundary, grant)
              .isInstanceOf(PlatformConfigurationException.class);
          p.owner().sql(grant.replaceFirst("^GRANT", "REVOKE").replace(" TO " + role, " FROM " + role)).update();
          assertThatCode(() -> new PlannerRuntimePrivilegeGuard(ds, TestLoggers.noop(), boundary).enforce())
              .as("%s passes again once the widening is revoked: %s", boundary, grant)
              .doesNotThrowAnyException();
        }
      }
    }
  }

  @Test
  void theGuardFailsClosedOnAMissingGrantAndTheGrantBlockIsANoOpWithoutTheRoles() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated()) {
      p.owner().sql("REVOKE INSERT ON planner.planner_sealed_day FROM " + RT).update();
      p.owner().sql("REVOKE EXECUTE ON FUNCTION planner.planner_shadow_record_hold(text, uuid) FROM " + RT).update();
      try (ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
        assertThatThrownBy(() -> new PlannerRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce()).isInstanceOf(PlatformConfigurationException.class);
      }
    }
    try (PlannerProvisioning p = PlannerProvisioning.migratedWithoutContextRoles()) {
      assertThat(p.owner().sql("SELECT count(*)::int FROM information_schema.role_table_grants WHERE table_schema = 'planner' AND grantee IN (?, ?)")
              .params(RT, BF)
              .query(Integer.class)
              .single())
          .as("no role, no grant: the V020 grant block is a safe no-op")
          .isZero();
    }
  }
}
