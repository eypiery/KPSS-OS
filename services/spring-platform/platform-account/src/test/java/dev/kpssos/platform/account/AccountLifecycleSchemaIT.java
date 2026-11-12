package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the Account Lifecycle schema shape and the immutable-audit foundation
 * (MIGRATION_ROADMAP §M12.1 / §M12.4 Stage 2). Fresh {@code V001 → V003}, and an upgrade
 * from a database already at {@code V002}.
 */
class AccountLifecycleSchemaIT {

  @Test
  void freshMigrationCreatesTheAccountLifecycleSchemaFromV001() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());

      assertThat(
              jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'account_lifecycle'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);

      List<String> tables =
          jdbc.sql(
                  "SELECT table_name FROM information_schema.tables"
                      + " WHERE table_schema = 'account_lifecycle' ORDER BY table_name")
              .query(String.class)
              .list();
      // V014's never-seeded account_deletion_policy is dropped by V015: the grace window is the validated configuration
      // value (W2-OWN-5, decided 2026-11-11 by delegated owner authority), not a table row
      assertThat(tables)
          .containsExactly(
              "account_initialization_checkpoint",
              "account_registration_receipt",
              "account_restriction", // V014 (W2-OWN-2): current platform-global restrictions
              "account_restriction_transition", // V014 (W2-OWN-2): immutable audited restriction changes
              "account_standing",
              "account_standing_transition",
              "outbox",
              "staff_allowlist_entry",
              "staff_allowlist_transition");

      // flyway_schema_history is one shared ledger in `public` for every migration on the
      // classpath, regardless of which schema each one targets — verified against the REAL
      // committed migration set (MigrationInventory), never a hardcoded list/count (a hardcoded
      // list goes stale on every legitimate new-context provisioning migration).
      List<String> versions =
          jdbc.sql(
                  "SELECT version FROM flyway_schema_history WHERE version IS NOT NULL AND success"
                      + " ORDER BY installed_rank")
              .query(String.class)
              .list();
      List<String> expected = MigrationInventory.versionNumbers().stream().map(v -> String.format("%03d", v)).toList();
      assertThat(versions).containsExactlyElementsOf(expected);
    }
  }

  @Test
  void upgradeFromADatabaseAlreadyAtV002Succeeds() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      // migratedWithoutRuntimeRole ran V001->V008; simulate the "already at V002" upgrade
      // path against a SECOND fresh database.
      String db2 = "acct_up_" + Long.toHexString(System.nanoTime());
      String url2 = PostgresSupport.createDatabase(db2);
      try {
        org.flywaydb.core.Flyway.configure()
            .dataSource(url2, PostgresSupport.adminUser(), PostgresSupport.adminPassword())
            .locations("classpath:db/migration")
            .target("002")
            .cleanDisabled(true)
            .load()
            .migrate();
        // now upgrade
        org.flywaydb.core.api.output.MigrateResult result =
            org.flywaydb.core.Flyway.configure()
                .dataSource(url2, PostgresSupport.adminUser(), PostgresSupport.adminPassword())
                .locations("classpath:db/migration")
                .cleanDisabled(true)
                .load()
                .migrate();
        // V003..head — real committed count minus the 2 already-applied foundation migrations.
        assertThat(result.migrationsExecuted).isEqualTo(MigrationInventory.count() - 2);
        assertThat(result.targetSchemaVersion).isEqualTo(MigrationInventory.headVersionPadded());

        long tables =
            PostgresSupport.scalar(
                "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'account_lifecycle'");
        // scalar() runs on the shared admin DB, not db2 — re-check via a fresh connection.
        JdbcClient jdbc =
            JdbcClient.create(PostgresSupport.dataSource(url2, PostgresSupport.adminUser(), PostgresSupport.adminPassword()));
        assertThat(
                jdbc.sql("SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'account_lifecycle'")
                    .query(Integer.class)
                    .single())
            .as("the same nine tables as a fresh install (V015 dropped V014's never-seeded account_deletion_policy, W2-OWN-5)")
            .isEqualTo(9);
      } finally {
        PostgresSupport.dropDatabaseIfExists(db2);
      }
    }
  }

  @Test
  void accountStandingRestrictsToTheFourCanonicalStates() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      for (String ok : List.of("active", "suspended", "pending_deletion", "terminated")) {
        jdbc.sql("INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (gen_random_uuid(), ?)")
            .param(ok)
            .update();
      }
      for (String bad : List.of("deleted", "disabled", "banned", "locked", "ACTIVE", "")) {
        assertThatThrownBy(
                () ->
                    jdbc.sql(
                            "INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (gen_random_uuid(), ?)")
                        .param(bad)
                        .update())
            .as("standing '%s' is not canonical", bad)
            .hasStackTraceContaining("chk_account_standing_state");
      }
    }
  }

  @Test
  void statusVersionCannotBeNegativeAndDefaultsToZero() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String user = java.util.UUID.randomUUID().toString();
      jdbc.sql("INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (?::uuid, 'active')")
          .param(user)
          .update();
      assertThat(
              jdbc.sql("SELECT status_version FROM account_lifecycle.account_standing WHERE user_id = ?::uuid")
                  .param(user)
                  .query(Long.class)
                  .single())
          .isZero();
      assertThatThrownBy(
              () ->
                  jdbc.sql("UPDATE account_lifecycle.account_standing SET status_version = -1 WHERE user_id = ?::uuid")
                      .param(user)
                      .update())
          .hasStackTraceContaining("chk_account_standing_status_version");
    }
  }

  @Test
  void userIdHasNoForeignKeyAndTheSchemaHasNoCrossContextFk() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      // No FOREIGN KEY constraints anywhere in the account_lifecycle schema — plain IDs only.
      long fks =
          jdbc.sql(
                  "SELECT count(*)::bigint FROM information_schema.table_constraints"
                      + " WHERE table_schema = 'account_lifecycle' AND constraint_type = 'FOREIGN KEY'")
              .query(Long.class)
              .single();
      assertThat(fks).isZero();
      // ... and no reference to auth / a sibling schema in any column default / constraint.
      long crossRefs =
          jdbc.sql(
                  "SELECT count(*)::bigint FROM information_schema.constraint_column_usage"
                      + " WHERE constraint_schema = 'account_lifecycle' AND table_schema <> 'account_lifecycle'")
              .query(Long.class)
              .single();
      assertThat(crossRefs).isZero();
    }
  }

  @Test
  void thereIsNoKnowledgeEngineRoleColumn() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      List<String> columns =
          jdbc.sql(
                  "SELECT lower(column_name) FROM information_schema.columns WHERE table_schema = 'account_lifecycle'")
              .query(String.class)
              .list();
      assertThat(columns)
          .noneMatch(c -> c.contains("ke_role") || c.contains("reviewer") || c.contains("publisher") || c.contains("role"));
      assertThat(columns).doesNotContain("email", "username", "password");
    }
  }

  @Test
  void duplicateStandingRowsForOneUserAreImpossible() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String user = java.util.UUID.randomUUID().toString();
      jdbc.sql("INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (?::uuid, 'active')")
          .param(user)
          .update();
      assertThatThrownBy(
              () ->
                  jdbc.sql(
                          "INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (?::uuid, 'suspended')")
                      .param(user)
                      .update())
          .hasStackTraceContaining("account_standing_pkey");
    }
  }

  @Test
  void transitionHistoryRejectsUpdateAndDeleteEvenForThePrivilegedOwner() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String user = java.util.UUID.randomUUID().toString();
      jdbc.sql(
              "INSERT INTO account_lifecycle.account_standing_transition"
                  + " (user_id, previous_standing, new_standing, status_version, reason)"
                  + " VALUES (?::uuid, NULL, 'active', 0, 'bootstrap')")
          .param(user)
          .update();

      assertThatThrownBy(
              () ->
                  jdbc.sql(
                          "UPDATE account_lifecycle.account_standing_transition SET reason = 'tampered'"
                              + " WHERE user_id = ?::uuid")
                      .param(user)
                      .update())
          .hasStackTraceContaining("append-only");
      assertThatThrownBy(
              () ->
                  jdbc.sql("DELETE FROM account_lifecycle.account_standing_transition WHERE user_id = ?::uuid")
                      .param(user)
                      .update())
          .hasStackTraceContaining("append-only");

      assertThat(
              jdbc.sql("SELECT count(*)::int FROM account_lifecycle.account_standing_transition WHERE user_id = ?::uuid")
                  .param(user)
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);
    }
  }
}
