package dev.kpssos.platform.assessment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.assessment.AssessmentProvisioning.Fixtures;
import dev.kpssos.platform.assessment.AssessmentRuntimePrivilegeGuard.Boundary;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the migration / runtime PRIVILEGE seam (§M28 / §M9.6 R3) of the three Assessment roles
 * (WAVE9_EXECUTION_BRIEF §2 T3, §4 W9-A). The matrix is asserted from the catalog (every table x every privilege, every
 * column) and behaviourally (real statements succeed or are refused with "permission denied"); the three startup guards
 * pass for the exact roles and fail closed for an over-privileged one.
 */
class AssessmentPrivilegeIT {

  private static final List<String> TABLE_PRIVILEGES = List.of("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER");
  private static final String RT = AssessmentProvisioning.RUNTIME_ROLE;
  private static final String GR = AssessmentProvisioning.GRADER_ROLE;
  private static final String BF = AssessmentProvisioning.BACKFILL_ROLE;
  private static final String PERMISSION_DENIED = "42501";

  private static Map<String, Map<String, Set<String>>> matrices() {
    Map<String, Map<String, Set<String>>> m = new LinkedHashMap<>();
    m.put(RT, AssessmentSchema.RUNTIME_PRIVILEGES);
    m.put(GR, AssessmentSchema.GRADER_PRIVILEGES);
    m.put(BF, AssessmentSchema.BACKFILL_PRIVILEGES);
    return m;
  }

  private static void assertDenied(JdbcClient jdbc, String sql, String why) {
    assertThatThrownBy(() -> jdbc.sql(sql).update())
        .as(why)
        .satisfies(e -> assertThat(AssessmentProvisioning.sqlState(e)).as("%s — SQLSTATE", why).isEqualTo(PERMISSION_DENIED));
  }

  private static void assertDeniedQuery(JdbcClient jdbc, String sql, String why) {
    assertThatThrownBy(() -> jdbc.sql(sql).query().listOfRows())
        .as(why)
        .satisfies(e -> assertThat(AssessmentProvisioning.sqlState(e)).as("%s — SQLSTATE", why).isEqualTo(PERMISSION_DENIED));
  }

  // ---- the catalog matrix -------------------------------------------------------------------------------------

  @Test
  void everyRoleHoldsExactlyTheV021TablePrivilegeMatrix() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      List<String> mismatches = new ArrayList<>();
      for (Map.Entry<String, Map<String, Set<String>>> role : matrices().entrySet()) {
        for (String table : AssessmentSchema.TABLES) {
          for (String privilege : TABLE_PRIVILEGES) {
            boolean actual =
                owner.sql("SELECT has_table_privilege(?, ?::regclass, ?)").params(role.getKey(), "assessment." + table, privilege).query(Boolean.class).single();
            if (actual != role.getValue().get(table).contains(privilege)) {
              mismatches.add(role.getKey() + " " + privilege + " " + table + " = " + actual);
            }
          }
        }
      }
      assertThat(mismatches).isEmpty();
      // the brief's headline facts, read from the same matrices (T3)
      assertThat(AssessmentSchema.RUNTIME_PRIVILEGES.get("grading_key")).containsExactly("INSERT");
      assertThat(AssessmentSchema.GRADER_PRIVILEGES.entrySet().stream().filter(e -> !e.getValue().isEmpty()).map(Map.Entry::getKey))
          .containsExactly("grading_key");
      for (String table : AssessmentSchema.TABLES) {
        assertThat(AssessmentSchema.RUNTIME_PRIVILEGES.get(table)).as("no runtime DELETE on %s", table).doesNotContain("DELETE");
        assertThat(AssessmentSchema.BACKFILL_PRIVILEGES.get(table).isEmpty())
            .as("backfill reaches %s iff it is a result / backfill state table", table)
            .isEqualTo(!AssessmentSchema.BACKFILL_TABLES.contains(table));
      }
    }
  }

  @Test
  void columnGrantsAreExactlyTheMatrixPlusTheListedColumnScopedUpdates() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      List<String> mismatches = new ArrayList<>();
      for (Map.Entry<String, Map<String, Set<String>>> role : matrices().entrySet()) {
        List<Map<String, Object>> columns =
            p.owner()
                .sql(
                    "SELECT c.relname AS t, a.attname AS col,"
                        + " has_column_privilege(?, c.oid, a.attnum, 'SELECT') AS s, has_column_privilege(?, c.oid, a.attnum, 'INSERT') AS i,"
                        + " has_column_privilege(?, c.oid, a.attnum, 'UPDATE') AS u, has_column_privilege(?, c.oid, a.attnum, 'REFERENCES') AS r"
                        + " FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace"
                        + " WHERE n.nspname = 'assessment' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped")
                .params(role.getKey(), role.getKey(), role.getKey(), role.getKey())
                .query()
                .listOfRows();
        assertThat(columns).hasSizeGreaterThan(60);
        for (Map<String, Object> row : columns) {
          String table = (String) row.get("t");
          String column = (String) row.get("col");
          Set<String> granted = role.getValue().get(table);
          boolean columnUpdate =
              role.getKey().equals(RT) && AssessmentSchema.RUNTIME_COLUMN_UPDATES.getOrDefault(table, List.of()).contains(column);
          String at = role.getKey() + " " + table + "." + column;
          if ((Boolean) row.get("s") != granted.contains("SELECT")) mismatches.add(at + " SELECT");
          if ((Boolean) row.get("i") != granted.contains("INSERT")) mismatches.add(at + " INSERT");
          if ((Boolean) row.get("u") != (granted.contains("UPDATE") || columnUpdate)) mismatches.add(at + " UPDATE");
          if ((Boolean) row.get("r")) mismatches.add(at + " REFERENCES");
        }
      }
      assertThat(mismatches).isEmpty();
    }
  }

  @Test
  void noRoleHasDdlAFunctionOrASiblingSchema() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      for (String role : List.of(RT, GR, BF)) {
        assertThat(owner.sql("SELECT has_schema_privilege(?, 'assessment', 'USAGE')").param(role).query(Boolean.class).single()).as(role).isTrue();
        assertThat(owner.sql("SELECT has_schema_privilege(?, 'assessment', 'CREATE')").param(role).query(Boolean.class).single())
            .as("%s has no DDL", role)
            .isFalse();
        assertThat(owner.sql("SELECT has_schema_privilege(?, 'question_bank', 'USAGE')").param(role).query(Boolean.class).single())
            .as("%s has no USAGE on question_bank", role)
            .isFalse();
        assertThat(owner.sql("SELECT count(*)::int FROM pg_proc f JOIN pg_namespace n ON n.oid = f.pronamespace"
                    + " WHERE n.nspname = 'assessment' AND has_function_privilege(?, f.oid, 'EXECUTE')")
                .param(role)
                .query(Integer.class)
                .single())
            .as("%s executes no Assessment function", role)
            .isZero();
      }
    }
  }

  // ---- behaviour ----------------------------------------------------------------------------------------------

  @Test
  void theRuntimeRoleWritesKeysButNeverReadsThemAndHasNoDelete() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      JdbcClient rt = p.as(RT, AssessmentProvisioning.RUNTIME_PW);
      assertThatCode(() -> rt.sql(Fixtures.insertPinnedQuestion(Fixtures.QUESTION_VERSION, Fixtures.HASH)).update()).doesNotThrowAnyException();
      assertThatCode(() -> rt.sql(Fixtures.insertGradingKey(Fixtures.QUESTION_VERSION, Fixtures.HASH)).update())
          .as("INSERT on grading_key is allowed")
          .doesNotThrowAnyException();
      assertDeniedQuery(rt, "SELECT * FROM assessment.grading_key", "SELECT grading_key");
      assertDeniedQuery(rt, "SELECT correct_option_id FROM assessment.grading_key", "SELECT grading_key.correct_option_id");
      assertDeniedQuery(rt, "SELECT 1 FROM question_bank.question_version", "QB schema");
      assertThatThrownBy(() -> rt.sql("SELECT 1 FROM question_bank.question_version").query().listOfRows())
          .hasStackTraceContaining("permission denied for schema question_bank");

      rt.sql(Fixtures.insertAttempt(Fixtures.ATTEMPT, Fixtures.USER)).update();
      rt.sql(Fixtures.insertAttemptQuestion(Fixtures.ATTEMPT, 1, Fixtures.QUESTION_VERSION, Fixtures.HASH)).update();
      // the re-answer upsert: UPDATE (selected_option_id, answered_at) is granted
      rt.sql(Fixtures.upsertAnswer(Fixtures.ATTEMPT, Fixtures.QUESTION_VERSION, null)).update();
      rt.sql(Fixtures.upsertAnswer(Fixtures.ATTEMPT, Fixtures.QUESTION_VERSION, Fixtures.CORRECT_OPTION)).update();
      // the cursor advances by UPDATE
      rt.sql("INSERT INTO assessment.pin_cursor (consumer_key, last_backbone_sequence, updated_at) VALUES ('c', 0, now())").update();
      assertThat(rt.sql("UPDATE assessment.pin_cursor SET last_backbone_sequence = 7, updated_at = now() WHERE consumer_key = 'c'").update()).isEqualTo(1);

      assertDenied(rt, "UPDATE assessment.attempt SET question_count = 2", "UPDATE attempt.question_count");
      assertDenied(rt, "UPDATE assessment.attempt_answer SET question_version_id = gen_random_uuid()", "UPDATE attempt_answer.question_version_id");
      assertDenied(rt, "UPDATE assessment.platform_outbox SET envelope = '{}'::jsonb", "UPDATE outbox envelope");
      for (String table : AssessmentSchema.TABLES) {
        assertDenied(rt, "DELETE FROM assessment." + table, "DELETE " + table);
      }
      assertDeniedQuery(rt, "SELECT 1 FROM assessment.backfill_checkpoint", "SELECT backfill_checkpoint");
      assertThat(rt.sql(Fixtures.submitAttempt(Fixtures.ATTEMPT)).update()).as("UPDATE attempt(status, submitted_at)").isEqualTo(1);
    }
  }

  @Test
  void theGraderRoleCanOnlyReadKeys() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      Fixtures.seedPinnedAttempt(p.owner());
      JdbcClient gr = p.as(GR, AssessmentProvisioning.GRADER_PW);
      assertThat(gr.sql("SELECT correct_option_id::text FROM assessment.grading_key").query(String.class).single())
          .isEqualTo(Fixtures.CORRECT_OPTION.toString());
      for (String table : AssessmentSchema.TABLES) {
        if (!table.equals("grading_key")) {
          assertDeniedQuery(gr, "SELECT 1 FROM assessment." + table, "grader SELECT " + table);
        }
      }
      assertDenied(gr, Fixtures.insertGradingKey(java.util.UUID.randomUUID(), Fixtures.HASH), "grader INSERT grading_key");
      assertDenied(gr, "DELETE FROM assessment.grading_key", "grader DELETE grading_key");
    }
  }

  @Test
  void theBackfillRoleSetReplacesBaselineRowsAndReachesNothingElse() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      JdbcClient bf = p.as(BF, AssessmentProvisioning.BACKFILL_PW);
      bf.sql(Fixtures.insertBaselineResult(Fixtures.BASELINE_RESULT, Fixtures.USER)).update();
      bf.sql(Fixtures.insertSection(Fixtures.BASELINE_RESULT, "s", "UNMAPPED")).update();
      bf.sql(Fixtures.insertTopic(Fixtures.BASELINE_RESULT, "t")).update();
      bf.sql("INSERT INTO assessment.backfill_checkpoint (run_key, after_user_id, pages, imported, skipped_ineligible, updated_at)"
              + " VALUES ('run', NULL, 0, 0, 0, now())")
          .update();
      bf.sql("INSERT INTO assessment.backfill_user_watermark (user_id, source_watermark, imported_at) VALUES ('" + Fixtures.USER + "', 3, now())").update();
      assertThat(bf.sql("SELECT pages FROM assessment.backfill_checkpoint WHERE run_key = 'run'").query(Integer.class).single()).isZero();
      assertThat(bf.sql("SELECT source_watermark FROM assessment.backfill_user_watermark").query(Long.class).single()).isEqualTo(3L);
      assertThat(bf.sql("DELETE FROM assessment.assessment_result WHERE user_id = ? AND origin = 'MIGRATION_BASELINE'").param(Fixtures.USER).update())
          .isEqualTo(1);

      for (String table : List.of("attempt", "attempt_question", "attempt_answer", "grading_key", "pinned_question", "pin_cursor", "pin_incident", "platform_outbox")) {
        assertDeniedQuery(bf, "SELECT 1 FROM assessment." + table, "backfill SELECT " + table);
      }
      assertDeniedQuery(bf, "SELECT 1 FROM question_bank.question_version", "backfill QB schema");
    }
  }

  @Test
  void noRoleCanAddToAWrittenAttemptResultAndTheBackfillRoleCanNeverWriteOne() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      String immutable = AssessmentSchema.SQLSTATE_ATTEMPT_RESULT_IMMUTABLE;
      Fixtures.seedPinnedAttempt(p.owner());
      p.owner().sql(Fixtures.submitAttempt(Fixtures.ATTEMPT)).update();
      javax.sql.DataSource runtime = p.poolAs(RT, AssessmentProvisioning.RUNTIME_PW);
      javax.sql.DataSource backfillPool = p.poolAs(BF, AssessmentProvisioning.BACKFILL_PW);
      JdbcClient rt = JdbcClient.create(runtime);
      JdbcClient bf = JdbcClient.create(backfillPool);

      // the backfill identity can never insert a SPRING_ATTEMPT result, even for a real submitted attempt
      assertThatThrownBy(() -> bf.sql(Fixtures.insertAttemptResult(Fixtures.ATTEMPT_RESULT, Fixtures.ATTEMPT, Fixtures.USER)).update())
          .as("backfill INSERT of a SPRING_ATTEMPT result")
          .satisfies(e -> assertThat(AssessmentProvisioning.sqlState(e)).isEqualTo(immutable));

      // the attempt engine writes the result and its sections in ONE transaction
      AssessmentProvisioning.inOneTransaction(
          runtime,
          Fixtures.insertAttemptResult(Fixtures.ATTEMPT_RESULT, Fixtures.ATTEMPT, Fixtures.USER),
          Fixtures.insertSection(Fixtures.ATTEMPT_RESULT, "matematik", "NOT_APPLICABLE"));

      // the backfill role can see the attempt result's id (SELECT on assessment_result) but cannot append to it
      assertThat(bf.sql("SELECT count(*)::int FROM assessment.assessment_result WHERE origin = 'SPRING_ATTEMPT'").query(Integer.class).single())
          .isEqualTo(1);
      assertThatThrownBy(() -> bf.sql(Fixtures.insertSection(Fixtures.ATTEMPT_RESULT, "fabricated", "NOT_APPLICABLE")).update())
          .as("backfill INSERT of a section onto an attempt result")
          .satisfies(e -> assertThat(AssessmentProvisioning.sqlState(e)).isEqualTo(immutable));
      assertThatThrownBy(() -> bf.sql("DELETE FROM assessment.result_section WHERE result_id = '" + Fixtures.ATTEMPT_RESULT + "'").update())
          .as("backfill DELETE of an attempt section")
          .satisfies(e -> assertThat(AssessmentProvisioning.sqlState(e)).isEqualTo(immutable));
      // nor can the runtime role in a later transaction
      assertThatThrownBy(() -> rt.sql(Fixtures.insertSection(Fixtures.ATTEMPT_RESULT, "fabricated", "NOT_APPLICABLE")).update())
          .as("runtime INSERT of a section onto an already written attempt result")
          .satisfies(e -> assertThat(AssessmentProvisioning.sqlState(e)).isEqualTo(immutable));

      assertThat(p.owner().sql("SELECT count(*)::int FROM assessment.result_section WHERE result_id = ?").param(Fixtures.ATTEMPT_RESULT).query(Integer.class).single())
          .as("the attempt result keeps exactly the section set its submit wrote")
          .isEqualTo(1);
    }
  }

  // ---- the startup guards -------------------------------------------------------------------------------------

  @Test
  void theThreeGuardsPassForTheExactRolesAndFailClosedWhenOverPrivileged() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource grader = p.newGraderDataSource();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      AssessmentRuntimePrivilegeGuard rtGuard = new AssessmentRuntimePrivilegeGuard(runtime, TestLoggers.noop(), Boundary.RUNTIME);
      AssessmentRuntimePrivilegeGuard grGuard = new AssessmentRuntimePrivilegeGuard(grader, TestLoggers.noop(), Boundary.GRADER);
      AssessmentRuntimePrivilegeGuard bfGuard = new AssessmentRuntimePrivilegeGuard(backfill, TestLoggers.noop(), Boundary.BACKFILL);
      assertThatCode(rtGuard::enforce).doesNotThrowAnyException();
      assertThatCode(grGuard::enforce).doesNotThrowAnyException();
      assertThatCode(bfGuard::enforce).doesNotThrowAnyException();

      // a role checked against another role's boundary fails
      assertThatThrownBy(new AssessmentRuntimePrivilegeGuard(grader, TestLoggers.noop(), Boundary.RUNTIME)::enforce)
          .isInstanceOf(PlatformConfigurationException.class);

      JdbcClient owner = p.owner();
      for (String[] widen :
          new String[][] {
            {"GRANT SELECT (correct_option_id) ON assessment.grading_key TO " + RT, "REVOKE SELECT (correct_option_id) ON assessment.grading_key FROM " + RT},
            {"GRANT DELETE ON assessment.attempt_answer TO " + RT, "REVOKE DELETE ON assessment.attempt_answer FROM " + RT},
            {"GRANT UPDATE (question_count) ON assessment.attempt TO " + RT, "REVOKE UPDATE (question_count) ON assessment.attempt FROM " + RT},
            {"GRANT SELECT ON assessment.backfill_checkpoint TO " + RT, "REVOKE SELECT ON assessment.backfill_checkpoint FROM " + RT},
            {"GRANT CREATE ON SCHEMA assessment TO " + RT, "REVOKE CREATE ON SCHEMA assessment FROM " + RT},
            {"GRANT USAGE ON SCHEMA question_bank TO " + RT, "REVOKE USAGE ON SCHEMA question_bank FROM " + RT},
            {"GRANT EXECUTE ON FUNCTION assessment.assessment_reject_mutation() TO " + RT,
              "REVOKE EXECUTE ON FUNCTION assessment.assessment_reject_mutation() FROM " + RT}
          }) {
        owner.sql(widen[0]).update();
        try {
          assertThatThrownBy(rtGuard::enforce).as("over-privileged: %s", widen[0]).isInstanceOf(PlatformConfigurationException.class);
        } finally {
          owner.sql(widen[1]).update();
        }
      }
      assertThatCode(rtGuard::enforce).as("restored").doesNotThrowAnyException();

      owner.sql("GRANT SELECT ON assessment.pinned_question TO " + GR).update();
      try {
        assertThatThrownBy(grGuard::enforce).isInstanceOf(PlatformConfigurationException.class);
      } finally {
        owner.sql("REVOKE SELECT ON assessment.pinned_question FROM " + GR).update();
      }
      owner.sql("GRANT SELECT ON assessment.attempt TO " + BF).update();
      try {
        assertThatThrownBy(bfGuard::enforce).isInstanceOf(PlatformConfigurationException.class);
      } finally {
        owner.sql("REVOKE SELECT ON assessment.attempt FROM " + BF).update();
      }
      // under-privileged fails closed too
      owner.sql("REVOKE INSERT ON assessment.grading_key FROM " + RT).update();
      assertThatThrownBy(rtGuard::enforce).isInstanceOf(PlatformConfigurationException.class);
    }
  }

  @Test
  void migratingWithoutTheRolesIsASafeNoOpAndTheGuardSqlNamesOnlyKnownTables() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migratedWithoutContextRoles()) {
      assertThat(p.owner().sql("SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'assessment'").query(Integer.class).single())
          .isEqualTo(AssessmentSchema.TABLES.size());
    }
    for (Boundary boundary : Boundary.values()) {
      String sql = AssessmentRuntimePrivilegeGuard.verifySql(boundary);
      assertThat(sql).startsWith("SELECT has_schema_privilege('assessment', 'USAGE')").doesNotContain("question_bank.");
    }
  }
}
