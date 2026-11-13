package dev.kpssos.platform.questionbank;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import dev.kpssos.platform.questionbank.QuestionBankProvisioning.Fixtures;
import dev.kpssos.platform.questionbank.QuestionBankRuntimePrivilegeGuard.Boundary;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the migration / runtime PRIVILEGE seam (§M28 / §M9.6 R3) for both Question
 * Bank roles, and decision T6 as a database fact: the runtime role writes the answer-key table but
 * can never read it; the secure reader reads that one table and nothing else. The matrix is asserted
 * twice: from the catalog (every table x every privilege, every column) and behaviourally (real
 * statements succeed or are refused with "permission denied").
 */
class QuestionBankPrivilegeIT {

  private static final List<String> TABLE_PRIVILEGES = List.of("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER");
  private static final String RT = QuestionBankProvisioning.RUNTIME_ROLE;
  private static final String SEC = QuestionBankProvisioning.SECURE_ROLE;
  private static final String SECRET = QuestionBankSchema.SECRET_TABLE;

  private static Set<String> expectedRuntime(String table) {
    Set<String> expected = new HashSet<>();
    if (!table.equals(SECRET)) expected.add("SELECT");
    if (!QuestionBankSchema.RUNTIME_READ_ONLY.contains(table)) expected.add("INSERT");
    if (table.equals(QuestionBankSchema.RUNTIME_TABLE_UPDATABLE)) expected.add("UPDATE");
    return expected;
  }

  private static Set<String> expectedSecure(String table) {
    return table.equals(SECRET) ? Set.of("SELECT") : Set.of();
  }

  // ---- the catalog matrix --------------------------------------------------------------------------

  @Test
  void bothRolesHoldExactlyTheV017TablePrivilegeMatrix() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      List<String> mismatches = new ArrayList<>();
      for (String table : QuestionBankSchema.TABLES) {
        for (String privilege : TABLE_PRIVILEGES) {
          for (Map.Entry<String, Boolean> role :
              Map.of(RT, expectedRuntime(table).contains(privilege), SEC, expectedSecure(table).contains(privilege)).entrySet()) {
            boolean actual =
                owner.sql("SELECT has_table_privilege(?, ?::regclass, ?)")
                    .params(role.getKey(), "question_bank." + table, privilege)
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
  void columnLevelPrivilegesMatchTheMatrixAndNoSecretColumnIsReadableByTheRuntimeRole() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      List<Map<String, Object>> columns =
          owner.sql(
                  "SELECT c.relname AS t, a.attname AS col,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'SELECT') AS rt_select,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'UPDATE') AS rt_update,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'INSERT') AS rt_insert,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'SELECT') AS sec_select,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'INSERT') AS sec_insert,"
                      + " has_column_privilege(?, c.oid, a.attnum, 'UPDATE') AS sec_update"
                      + " FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace"
                      + " WHERE n.nspname = 'question_bank' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped")
              .params(RT, RT, RT, SEC, SEC, SEC)
              .query()
              .listOfRows();
      assertThat(columns).hasSizeGreaterThan(60);
      List<String> mismatches = new ArrayList<>();
      for (Map<String, Object> row : columns) {
        String table = (String) row.get("t");
        String column = (String) row.get("col");
        boolean expectRtSelect = !table.equals(SECRET);
        boolean expectRtUpdate =
            table.equals("platform_outbox") || QuestionBankSchema.RUNTIME_COLUMN_UPDATES.getOrDefault(table, List.of()).contains(column);
        boolean expectSecSelect = table.equals(SECRET);
        if ((Boolean) row.get("rt_select") != expectRtSelect) mismatches.add("runtime SELECT " + table + "." + column);
        if ((Boolean) row.get("rt_update") != expectRtUpdate) mismatches.add("runtime UPDATE " + table + "." + column);
        if ((Boolean) row.get("rt_insert") == QuestionBankSchema.RUNTIME_READ_ONLY.contains(table)) mismatches.add("runtime INSERT " + table + "." + column);
        if ((Boolean) row.get("sec_select") != expectSecSelect) mismatches.add("secure SELECT " + table + "." + column);
        if ((Boolean) row.get("sec_insert")) mismatches.add("secure INSERT " + table + "." + column);
        if ((Boolean) row.get("sec_update")) mismatches.add("secure UPDATE " + table + "." + column);
      }
      assertThat(mismatches).isEmpty();
    }
  }

  @Test
  void neitherRoleHasAnyGrantOutsideItsOwnSchemaNorCanItCreateObjects() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      for (String role : List.of(RT, SEC)) {
        assertThat(
                owner.sql("SELECT count(*)::int FROM information_schema.role_table_grants WHERE grantee = ? AND table_schema <> 'question_bank'")
                    .param(role)
                    .query(Integer.class)
                    .single())
            .as("%s has no table grant outside question_bank", role)
            .isZero();
        assertThat(
                owner.sql(
                        "SELECT count(*)::int FROM pg_namespace WHERE nspname NOT IN ('question_bank', 'public', 'pg_catalog', 'information_schema')"
                            + " AND nspname NOT LIKE 'pg_toast%' AND nspname NOT LIKE 'pg_temp%' AND has_schema_privilege(?, oid, 'USAGE')")
                    .param(role)
                    .query(Integer.class)
                    .single())
            .as("%s has USAGE on no sibling context schema", role)
            .isZero();
        assertThat(owner.sql("SELECT has_schema_privilege(?, 'question_bank', 'CREATE')").param(role).query(Boolean.class).single()).isFalse();
      }
    }
  }

  // ---- runtime role, behaviourally ------------------------------------------------------------------------

  @Test
  void theRuntimeRoleAuthorsPublishesAndCasesTheStatusButNeverRewritesAnything() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient app = runtime.jdbc();
      assertThatCode(() -> Fixtures.authoringRows(app)).as("the whole authoring + publication chain, secret included").doesNotThrowAnyException();
      assertThatThrownBy(() -> Fixtures.roleGrant(app, Fixtures.REVIEWER, "release_manager", "GRANT"))
          .as("the runtime identity can never grant an authoring role (to itself or anyone)")
          .hasStackTraceContaining("permission denied");
      assertThat(app.sql("SELECT count(*)::int FROM question_bank.question_bank_role_grant").query(Integer.class).single())
          .as("but it reads the role log")
          .isZero();
      assertThatCode(() -> Fixtures.outboxRow(app, UUID.randomUUID())).doesNotThrowAnyException();

      String q = Fixtures.QUESTION.toString();
      assertThat(app.sql("UPDATE question_bank.question SET status = 'review', updated_at = now() WHERE id = ?::uuid AND status = 'draft'").param(q).update())
          .as("the status compare-and-set")
          .isEqualTo(1);
      assertThat(app.sql("UPDATE question_bank.question SET status = 'approved', updated_at = now() WHERE id = ?::uuid AND status = 'draft'").param(q).update())
          .as("a stale CAS changes nothing")
          .isZero();

      for (String forbidden :
          new String[] {
            "UPDATE question_bank.question SET subject = 'tarih'",
            "UPDATE question_bank.question SET origin = origin",
            "UPDATE question_bank.question SET created_by = created_by",
            "UPDATE question_bank.question SET unit_owner_id = unit_owner_id",
            "UPDATE question_bank.question SET domain_owner_id = domain_owner_id",
            "UPDATE question_bank.question SET id = id",
            "UPDATE question_bank.question_version SET stem = stem",
            "UPDATE question_bank.question_draft_revision SET body = body",
            "UPDATE question_bank.question_review SET outcome = 'approve'",
            "UPDATE question_bank.question_bank_role_grant SET action = 'REVOKE'",
            "DELETE FROM question_bank.question",
            "DELETE FROM question_bank.platform_outbox",
            "TRUNCATE question_bank.question",
            "TRUNCATE question_bank.platform_outbox"
          }) {
        assertThatThrownBy(() -> app.sql(forbidden).update())
            .as("runtime role must be denied by PRIVILEGE (not by a trigger or a missing column): %s", forbidden)
            .hasStackTraceContaining("permission denied");
      }
      for (String table : QuestionBankSchema.APPEND_ONLY_TABLES) {
        assertThatThrownBy(() -> app.sql("DELETE FROM question_bank." + table).update()).as("DELETE %s", table).hasStackTraceContaining("permission denied");
        assertThatThrownBy(() -> app.sql("TRUNCATE question_bank." + table).update()).as("TRUNCATE %s", table).hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test
  void theRuntimeRoleCanWriteTheAnswerKeyButNeverReadItBackInAnyForm() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient app = runtime.jdbc();
      Fixtures.authoredChain(app);
      Fixtures.authoredVersion(app, Fixtures.VERSION, Fixtures.QUESTION, 1, 1);
      assertThatCode(() -> Fixtures.secret(app, Fixtures.VERSION)).as("INSERT inside the publish transaction").doesNotThrowAnyException();

      for (String read :
          new String[] {
            "SELECT * FROM question_bank.question_version_secret",
            "SELECT answer_key FROM question_bank.question_version_secret",
            "SELECT count(*) FROM question_bank.question_version_secret",
            "SELECT v.id FROM question_bank.question_version v JOIN question_bank.question_version_secret s ON s.question_version_id = v.id",
            "INSERT INTO question_bank.question_version_secret (question_version_id, answer_key, created_at)"
                + " VALUES ('" + Fixtures.VERSION + "', '{}', now()) RETURNING answer_key",
            "UPDATE question_bank.question_version_secret SET answer_key = answer_key",
            "DELETE FROM question_bank.question_version_secret"
          }) {
        assertThatThrownBy(() -> app.sql(read).query().listOfRows()).as("T6: %s", read).hasStackTraceContaining("permission denied");
      }
      // the published, learner-safe half stays fully readable
      assertThat(app.sql("SELECT count(*)::int FROM question_bank.question_version").query(Integer.class).single()).isEqualTo(1);
    }
  }

  // ---- secure reader, behaviourally --------------------------------------------------------------------------

  @Test
  void theSecureReaderReadsTheAnswerKeyAndNothingElse() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource secure = p.newSecureDataSource()) {
      Fixtures.authoringRows(runtime.jdbc());
      Fixtures.roleGrant(JdbcClient.create(p.ownerConnection()), Fixtures.AUTHOR, "author", "GRANT");
      Fixtures.outboxRow(runtime.jdbc(), UUID.randomUUID());
      JdbcClient sec = secure.jdbc();

      assertThat(
              sec.sql("SELECT answer_key::text FROM question_bank.question_version_secret WHERE question_version_id = ?::uuid")
                  .param(Fixtures.VERSION.toString())
                  .query(String.class)
                  .single())
          .contains(QuestionBankIdentity.optionId(Fixtures.VERSION, 2).toString());

      for (String table : QuestionBankSchema.TABLES) {
        if (table.equals(SECRET)) continue;
        assertThatThrownBy(() -> sec.sql("SELECT * FROM question_bank." + table).query().listOfRows())
            .as("the secure reader may not read %s", table)
            .hasStackTraceContaining("permission denied");
      }
      for (String forbidden :
          new String[] {
            "INSERT INTO question_bank.question_version_secret (question_version_id, answer_key, created_at)"
                + " VALUES ('" + UUID.randomUUID() + "', '{}', now())",
            "UPDATE question_bank.question_version_secret SET answer_key = answer_key",
            "DELETE FROM question_bank.question_version_secret",
            "TRUNCATE question_bank.question_version_secret",
            "UPDATE question_bank.question SET status = 'review'",
            "INSERT INTO question_bank.platform_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)"
                + " VALUES (gen_random_uuid(), 'x', '1', 'x', 'x', '{}')"
          }) {
        assertThatThrownBy(() -> sec.sql(forbidden).update()).as("the secure reader must be denied: %s", forbidden).hasStackTraceContaining("permission denied");
      }
    }
  }

  // ---- isolation -------------------------------------------------------------------------------------------

  @Test
  void neitherRoleCanRunDdlInItsOwnSchema() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource secure = p.newSecureDataSource()) {
      for (JdbcClient jdbc : List.of(runtime.jdbc(), secure.jdbc())) {
        assertThatThrownBy(() -> jdbc.sql("CREATE TABLE question_bank.sneaky (id int)").update()).hasStackTraceContaining("permission denied");
        assertThatThrownBy(() -> jdbc.sql("ALTER TABLE question_bank.question ADD COLUMN sneaky text").update()).hasStackTraceContaining("must be owner");
        assertThatThrownBy(() -> jdbc.sql("DROP TRIGGER trg_question_version_append_only ON question_bank.question_version").update())
            .hasStackTraceContaining("must be owner");
        assertThatThrownBy(() -> jdbc.sql("ALTER TABLE question_bank.question_version_secret DISABLE TRIGGER ALL").update())
            .hasStackTraceContaining("must be owner");
        // without the grant option PostgreSQL either refuses or warns "no privileges were granted" —
        // either way the secret's audience must be unchanged afterwards
        try {
          jdbc.sql("GRANT SELECT ON question_bank.question_version_secret TO PUBLIC").update();
        } catch (RuntimeException refused) {
          // refused outright: also fine
        }
      }
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      assertThat(owner.sql("SELECT has_table_privilege('public', 'question_bank.question_version_secret', 'SELECT')").query(Boolean.class).single())
          .as("no role can widen the secret's audience")
          .isFalse();
      assertThat(owner.sql("SELECT has_table_privilege(?, 'question_bank.question_version_secret', 'SELECT')").param(RT).query(Boolean.class).single())
          .isFalse();
    }
  }

  @Test
  void theMigrationRoleAndTheContextRolesAreDistinctIdentities() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource secure = p.newSecureDataSource()) {
      String migrationRole = JdbcClient.create(p.ownerConnection()).sql("SELECT current_user").query(String.class).single();
      assertThat(migrationRole).startsWith("qb_owner_");
      assertThat(runtime.jdbc().sql("SELECT current_user").query(String.class).single()).isEqualTo(RT);
      assertThat(secure.jdbc().sql("SELECT current_user").query(String.class).single()).isEqualTo(SEC);
    }
  }

  @Test
  void neitherRoleCanReachAnySiblingContextTable() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource secure = p.newSecureDataSource()) {
      for (JdbcClient jdbc : List.of(runtime.jdbc(), secure.jdbc())) {
        for (String table :
            new String[] {
              "public.platform_outbox",
              "account_lifecycle.account_standing",
              "curriculum_registry.curriculum_version",
              "exam_catalog.exam_version",
              "preparation.preparation",
              "knowledge_engine.concept",
              "knowledge_engine.block_version"
            }) {
          assertThatThrownBy(() -> jdbc.sql("SELECT * FROM " + table).query().listOfRows())
              .as("no cross-context read of %s", table)
              .hasStackTraceContaining("permission denied");
        }
      }
    }
  }

  @Test
  void aForeignRoleCannotReachTheQuestionBankTables() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated()) {
      String foreignRole = "qb_foreign_" + Long.toHexString(System.nanoTime());
      String pw = "syn_foreign_pw";
      PostgresSupport.execAdmin("CREATE ROLE " + foreignRole + " LOGIN PASSWORD '" + pw + "'");
      try (HikariDataSource foreign = p.poolAs(foreignRole, pw)) {
        for (String table : new String[] {"question_bank.question", "question_bank.question_version", "question_bank.question_version_secret"}) {
          assertThatThrownBy(() -> JdbcClient.create(foreign).sql("SELECT * FROM " + table).query().listOfRows()).hasStackTraceContaining("permission denied");
        }
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreignRole);
      }
    }
  }

  // ---- the startup privilege guards -------------------------------------------------------------------------

  @Test
  void eachGuardAcceptsExactlyItsOwnCanonicalBoundaryAndRejectsTheOther() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource secure = p.newSecureDataSource()) {
      assertThatCode(() -> new QuestionBankRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce()).doesNotThrowAnyException();
      assertThatCode(() -> new QuestionBankRuntimePrivilegeGuard(secure, TestLoggers.noop(), Boundary.SECURE_READER).enforce()).doesNotThrowAnyException();
      assertThatThrownBy(() -> new QuestionBankRuntimePrivilegeGuard(secure, TestLoggers.noop(), Boundary.RUNTIME).enforce())
          .isInstanceOf(PlatformConfigurationException.class);
      assertThatThrownBy(() -> new QuestionBankRuntimePrivilegeGuard(runtime, TestLoggers.noop(), Boundary.SECURE_READER).enforce())
          .isInstanceOf(PlatformConfigurationException.class);
    }
  }

  @Test
  void theRuntimeGuardFailsClosedWhenTheSchemaIsMissing() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      JdbcClient.create(p.ownerConnection()).sql("DROP SCHEMA question_bank CASCADE").update();
      assertThatThrownBy(() -> new QuestionBankRuntimePrivilegeGuard(runtime, TestLoggers.noop()).enforce())
          .isInstanceOf(PlatformConfigurationException.class);
    }
  }

  /** Each pair is {drift, its exact inverse}: applied, the guard must fail closed; reverted, it must pass again. */
  @Test
  void theRuntimeGuardFailsClosedForAnOverPrivilegedRuntimeRole() {
    String[][] drifts = {
      {"GRANT SELECT ON question_bank.question_version_secret TO " + RT, "REVOKE SELECT ON question_bank.question_version_secret FROM " + RT},
      {"GRANT SELECT (answer_key) ON question_bank.question_version_secret TO " + RT, "REVOKE SELECT (answer_key) ON question_bank.question_version_secret FROM " + RT},
      {"GRANT REFERENCES (question_version_id) ON question_bank.question_version_secret TO " + RT, "REVOKE REFERENCES (question_version_id) ON question_bank.question_version_secret FROM " + RT},
      {"GRANT DELETE ON question_bank.question TO " + RT, "REVOKE DELETE ON question_bank.question FROM " + RT},
      {"GRANT UPDATE (subject) ON question_bank.question TO " + RT, "REVOKE UPDATE (subject) ON question_bank.question FROM " + RT},
      {
        "GRANT UPDATE ON question_bank.question TO " + RT,
        // a table-level REVOKE also drops the column grants, so the inverse re-grants the canonical columns
        "REVOKE UPDATE ON question_bank.question FROM " + RT + "; GRANT UPDATE (status, updated_at) ON question_bank.question TO " + RT
      },
      {"GRANT UPDATE (stem) ON question_bank.question_version TO " + RT, "REVOKE UPDATE (stem) ON question_bank.question_version FROM " + RT},
      {"GRANT DELETE ON question_bank.question_version TO " + RT, "REVOKE DELETE ON question_bank.question_version FROM " + RT},
      {"GRANT TRUNCATE ON question_bank.question_review TO " + RT, "REVOKE TRUNCATE ON question_bank.question_review FROM " + RT},
      {"GRANT REFERENCES ON question_bank.question TO " + RT, "REVOKE REFERENCES ON question_bank.question FROM " + RT},
      {"GRANT TRIGGER ON question_bank.question_version TO " + RT, "REVOKE TRIGGER ON question_bank.question_version FROM " + RT},
      {"GRANT DELETE ON question_bank.platform_outbox TO " + RT, "REVOKE DELETE ON question_bank.platform_outbox FROM " + RT},
      {"GRANT CREATE ON SCHEMA question_bank TO " + RT, "REVOKE CREATE ON SCHEMA question_bank FROM " + RT},
      {"GRANT INSERT ON question_bank.question_bank_role_grant TO " + RT, "REVOKE INSERT ON question_bank.question_bank_role_grant FROM " + RT},
      {"GRANT INSERT (user_id) ON question_bank.question_bank_role_grant TO " + RT, "REVOKE INSERT (user_id) ON question_bank.question_bank_role_grant FROM " + RT},
      {"GRANT UPDATE (domain_owner_id) ON question_bank.question TO " + RT, "REVOKE UPDATE (domain_owner_id) ON question_bank.question FROM " + RT},
      // outside the known V017 table set: an extra question_bank relation, a sibling schema, public
      {
        "CREATE TABLE question_bank.sneaky_extra (id int); GRANT SELECT ON question_bank.sneaky_extra TO " + RT,
        "DROP TABLE question_bank.sneaky_extra"
      },
      {"GRANT SELECT ON exam_catalog.exam_version TO " + RT, "REVOKE SELECT ON exam_catalog.exam_version FROM " + RT},
      {"GRANT USAGE ON SCHEMA knowledge_engine TO " + RT, "REVOKE USAGE ON SCHEMA knowledge_engine FROM " + RT},
      {"GRANT SELECT ON public.flyway_schema_history TO " + RT, "REVOKE SELECT ON public.flyway_schema_history FROM " + RT}
    };
    assertGuardFailsForEachDrift(drifts, Boundary.RUNTIME, "runtime over-privilege");
  }

  @Test
  void theRuntimeGuardFailsClosedForAnUnderPrivilegedRuntimeRole() {
    String[][] drifts = {
      {"REVOKE INSERT ON question_bank.question_version_secret FROM " + RT, "GRANT INSERT ON question_bank.question_version_secret TO " + RT},
      {"REVOKE INSERT ON question_bank.question_review FROM " + RT, "GRANT INSERT ON question_bank.question_review TO " + RT},
      {"REVOKE SELECT ON question_bank.question_version FROM " + RT, "GRANT SELECT ON question_bank.question_version TO " + RT},
      {"REVOKE UPDATE (status) ON question_bank.question FROM " + RT, "GRANT UPDATE (status) ON question_bank.question TO " + RT},
      {"REVOKE UPDATE ON question_bank.platform_outbox FROM " + RT, "GRANT UPDATE ON question_bank.platform_outbox TO " + RT},
      {"REVOKE SELECT ON question_bank.question_bank_role_grant FROM " + RT, "GRANT SELECT ON question_bank.question_bank_role_grant TO " + RT},
      {"REVOKE USAGE ON SCHEMA question_bank FROM " + RT, "GRANT USAGE ON SCHEMA question_bank TO " + RT}
    };
    assertGuardFailsForEachDrift(drifts, Boundary.RUNTIME, "runtime under-privilege");
  }

  @Test
  void theSecureReaderGuardFailsClosedForAnyDriftInEitherDirection() {
    String[][] drifts = {
      {"GRANT SELECT ON question_bank.question_version TO " + SEC, "REVOKE SELECT ON question_bank.question_version FROM " + SEC},
      {"GRANT SELECT (stem) ON question_bank.question_version TO " + SEC, "REVOKE SELECT (stem) ON question_bank.question_version FROM " + SEC},
      {"GRANT INSERT ON question_bank.question_version_secret TO " + SEC, "REVOKE INSERT ON question_bank.question_version_secret FROM " + SEC},
      {"GRANT UPDATE (rubric) ON question_bank.question_version_secret TO " + SEC, "REVOKE UPDATE (rubric) ON question_bank.question_version_secret FROM " + SEC},
      {"GRANT DELETE ON question_bank.question_version_secret TO " + SEC, "REVOKE DELETE ON question_bank.question_version_secret FROM " + SEC},
      {"GRANT INSERT ON question_bank.platform_outbox TO " + SEC, "REVOKE INSERT ON question_bank.platform_outbox FROM " + SEC},
      {"GRANT CREATE ON SCHEMA question_bank TO " + SEC, "REVOKE CREATE ON SCHEMA question_bank FROM " + SEC},
      {"GRANT SELECT ON knowledge_engine.concept TO " + SEC, "REVOKE SELECT ON knowledge_engine.concept FROM " + SEC},
      {
        "CREATE TABLE question_bank.sneaky_extra (id int); GRANT SELECT ON question_bank.sneaky_extra TO " + SEC,
        "DROP TABLE question_bank.sneaky_extra"
      },
      {"REVOKE SELECT ON question_bank.question_version_secret FROM " + SEC, "GRANT SELECT ON question_bank.question_version_secret TO " + SEC},
      {"REVOKE USAGE ON SCHEMA question_bank FROM " + SEC, "GRANT USAGE ON SCHEMA question_bank TO " + SEC}
    };
    assertGuardFailsForEachDrift(drifts, Boundary.SECURE_READER, "secure reader drift");
  }

  /** CREATE on {@code public}: only the database admin can grant it (the owner holds no grant option). */
  @Test
  void bothGuardsFailClosedWhenARoleMayCreateObjectsInPublic() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource();
        ContextBoundDataSource secure = p.newSecureDataSource()) {
      for (Object[] c : new Object[][] {{RT, runtime, Boundary.RUNTIME}, {SEC, secure, Boundary.SECURE_READER}}) {
        QuestionBankRuntimePrivilegeGuard guard = new QuestionBankRuntimePrivilegeGuard((ContextBoundDataSource) c[1], TestLoggers.noop(), (Boundary) c[2]);
        assertThatCode(guard::enforce).doesNotThrowAnyException();
        PostgresSupport.execAdminOn(p.adminUrl, "GRANT CREATE ON SCHEMA public TO " + c[0]);
        assertThatCode(guard::enforce).as("CREATE on public for %s", c[0]).isInstanceOf(PlatformConfigurationException.class);
        PostgresSupport.execAdminOn(p.adminUrl, "REVOKE CREATE ON SCHEMA public FROM " + c[0]);
        assertThatCode(guard::enforce).doesNotThrowAnyException();
      }
    }
  }

  private static void assertGuardFailsForEachDrift(String[][] drifts, Boundary boundary, String kind) {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource ds = boundary == Boundary.RUNTIME ? p.newRuntimeDataSource() : p.newSecureDataSource()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      QuestionBankRuntimePrivilegeGuard guard = new QuestionBankRuntimePrivilegeGuard(ds, TestLoggers.noop(), boundary);
      assertThatCode(guard::enforce).as("canonical boundary before any drift").doesNotThrowAnyException();
      for (String[] drift : drifts) {
        owner.sql(drift[0]).update();
        assertThatCode(guard::enforce).as("%s must fail closed: %s", kind, drift[0]).isInstanceOf(PlatformConfigurationException.class);
        owner.sql(drift[1]).update();
        assertThatCode(guard::enforce).as("reverting %s restores the canonical boundary", drift[0]).doesNotThrowAnyException();
      }
    }
  }
}
