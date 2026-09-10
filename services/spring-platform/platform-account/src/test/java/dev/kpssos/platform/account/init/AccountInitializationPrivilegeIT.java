package dev.kpssos.platform.account.init;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the W2-C migration / backfill / runtime PRIVILEGE seam (§M39). The
 * dedicated {@code kpss_account_lifecycle_backfill} role can EXECUTE ONLY the sanctioned
 * baseline + checkpoint primitives and SELECT the three tables — no raw DML, no
 * {@code apply_standing_transition}, no DDL / role admin / sibling schema / Flyway history.
 * The ordinary runtime role gains NOTHING on the checkpoint objects.
 */
class AccountInitializationPrivilegeIT {

  private ContextBoundDataSource backfill(AccountLifecycleProvisioning p) {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "account-lifecycle-backfill",
            p.adminUrl,
            AccountLifecycleProvisioning.SCHEMA,
            AccountLifecycleProvisioning.BACKFILL_ROLE,
            AccountLifecycleProvisioning.BACKFILL_PW,
            2));
  }

  private ContextBoundDataSource runtime(AccountLifecycleProvisioning p) {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "account-lifecycle",
            p.adminUrl,
            AccountLifecycleProvisioning.SCHEMA,
            AccountLifecycleProvisioning.RUNTIME_ROLE,
            AccountLifecycleProvisioning.RUNTIME_PW,
            2));
  }

  @Test // 24
  void theBackfillRoleCanExecuteOnlyTheSanctionedW2cSeam() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource bf = backfill(p)) {
      JdbcClient app = bf.jdbc();
      String batch = "seam-check";
      String user = UUID.randomUUID().toString();

      assertThatCode(
              () -> {
                app.sql("SELECT 1 FROM account_lifecycle.bootstrap_active_standing(?::uuid, 'w2c-init')")
                    .param(user)
                    .query()
                    .listOfRows();
                app.sql(
                        "SELECT 1 FROM account_lifecycle.begin_initialization_batch(?, ?, 1, 1, 0)")
                    .params(batch, "0123456789abcdef0123456789abcdef")
                    .query()
                    .listOfRows();
                app.sql("SELECT 1 FROM account_lifecycle.advance_initialization_checkpoint(?, 0, 1, 1, 0)")
                    .param(batch)
                    .query()
                    .listOfRows();
                app.sql("SELECT 1 FROM account_lifecycle.complete_initialization_batch(?, 1)")
                    .param(batch)
                    .query()
                    .listOfRows();
                app.sql("SELECT account_lifecycle.reconcile_backfill_privileges()").query().listOfRows();
                app.sql("SELECT count(*) FROM account_lifecycle.account_standing").query().listOfRows();
                app.sql("SELECT count(*) FROM account_lifecycle.account_standing_transition").query().listOfRows();
                app.sql("SELECT count(*) FROM account_lifecycle.account_initialization_checkpoint")
                    .query()
                    .listOfRows();
              })
          .doesNotThrowAnyException();
    }
  }

  @Test // 25
  void theBackfillRoleIsDeniedApplyStandingTransition() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource bf = backfill(p)) {
      assertThatThrownBy(
              () ->
                  bf.jdbc()
                      .sql(
                          "SELECT account_lifecycle.apply_standing_transition(gen_random_uuid(), 0, 'suspended', 'x')")
                      .query()
                      .listOfRows())
          .hasStackTraceContaining("permission denied");
    }
  }

  @Test // 26
  void theBackfillRoleIsDeniedEveryRawStandingAuditAndCheckpointDml() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource bf = backfill(p)) {
      JdbcClient app = bf.jdbc();
      for (String forbidden :
          new String[] {
            "INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (gen_random_uuid(), 'active')",
            "UPDATE account_lifecycle.account_standing SET standing = 'terminated'",
            "DELETE FROM account_lifecycle.account_standing",
            "INSERT INTO account_lifecycle.account_standing_transition"
                + " (user_id, new_standing, status_version, reason) VALUES (gen_random_uuid(), 'active', 0, 'forged')",
            "DELETE FROM account_lifecycle.account_standing_transition",
            "INSERT INTO account_lifecycle.account_initialization_checkpoint (batch_id, source_view_token)"
                + " VALUES ('forged', '0123456789abcdef')",
            "UPDATE account_lifecycle.account_initialization_checkpoint SET last_committed_index = 999",
            "DELETE FROM account_lifecycle.account_initialization_checkpoint",
            "TRUNCATE account_lifecycle.account_initialization_checkpoint"
          }) {
        assertThatThrownBy(() -> app.sql(forbidden).update())
            .as("backfill role must be denied: %s", forbidden)
            .hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test // 27
  void theBackfillRoleIsDeniedDdlRoleAdminAndSiblingSchema() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource bf = backfill(p)) {
      JdbcClient app = bf.jdbc();
      assertThatThrownBy(() -> app.sql("CREATE TABLE account_lifecycle.sneaky (id int)").update())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(
              () -> app.sql("ALTER TABLE account_lifecycle.account_standing ADD COLUMN sneaky text").update())
          .hasStackTraceContaining("must be owner");
      assertThatThrownBy(() -> app.sql("CREATE ROLE kpss_sneaky_bf LOGIN").update())
          .hasStackTraceContaining("permission denied");
      assertThatThrownBy(
              () ->
                  app.sql("SELECT account_lifecycle.reconcile_runtime_privileges()").query().listOfRows())
          .hasStackTraceContaining("permission denied");
      for (String table : new String[] {"platform_outbox", "platform_work_queue", "platform_idempotency_key"}) {
        assertThatThrownBy(() -> app.sql("SELECT * FROM public." + table).query().listOfRows())
            .hasStackTraceContaining("permission denied");
      }
      assertThatThrownBy(() -> app.sql("DELETE FROM public.flyway_schema_history").update())
          .hasStackTraceContaining("permission denied");
      // a self-GRANT by a role without grant option is a PostgreSQL no-op, not a widening
      app.sql(
              "GRANT INSERT ON account_lifecycle.account_standing TO "
                  + AccountLifecycleProvisioning.BACKFILL_ROLE)
          .update();
      assertThat(
              app.sql(
                      "SELECT has_table_privilege('"
                          + AccountLifecycleProvisioning.BACKFILL_ROLE
                          + "', 'account_lifecycle.account_standing', 'INSERT')")
                  .query(Boolean.class)
                  .single())
          .isFalse();
    }
  }

  @Test // 23
  void theOrdinaryRuntimeRoleGainsNothingOnTheCheckpointObjects() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        ContextBoundDataSource rt = runtime(p)) {
      JdbcClient app = rt.jdbc();
      for (String forbidden :
          new String[] {
            "SELECT * FROM account_lifecycle.account_initialization_checkpoint",
            "INSERT INTO account_lifecycle.account_initialization_checkpoint (batch_id, source_view_token)"
                + " VALUES ('x', '0123456789abcdef')",
            "UPDATE account_lifecycle.account_initialization_checkpoint SET status = 'completed'",
            "DELETE FROM account_lifecycle.account_initialization_checkpoint",
            "SELECT account_lifecycle.begin_initialization_batch('x', '0123456789abcdef', 0, 0, 0)",
            "SELECT account_lifecycle.advance_initialization_checkpoint('x', 0, 1, 1, 0)",
            "SELECT account_lifecycle.complete_initialization_batch('x', 0)",
            "SELECT account_lifecycle.reconcile_backfill_privileges()"
          }) {
        assertThatThrownBy(() -> app.sql(forbidden).query().listOfRows())
            .as("runtime role must be denied: %s", forbidden)
            .hasStackTraceContaining("permission denied");
      }
    }
  }

  @Test // 28
  void aForeignRoleAndPublicAreDeniedEveryW2cPrivilegedFunction() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      String foreignRole = "acct_foreign_bf_" + Long.toHexString(System.nanoTime());
      String pw = "syn_foreign_bf_pw";
      PostgresSupport.execAdmin("CREATE ROLE " + foreignRole + " LOGIN PASSWORD '" + pw + "'");
      try (HikariDataSource foreign = p.poolAs(foreignRole, pw)) {
        JdbcClient jdbc = JdbcClient.create(foreign);
        for (String forbidden :
            new String[] {
              "SELECT account_lifecycle.begin_initialization_batch('x', '0123456789abcdef', 0, 0, 0)",
              "SELECT account_lifecycle.advance_initialization_checkpoint('x', 0, 1, 1, 0)",
              "SELECT account_lifecycle.complete_initialization_batch('x', 0)",
              "SELECT account_lifecycle.reconcile_backfill_privileges()",
              "SELECT * FROM account_lifecycle.account_initialization_checkpoint"
            }) {
          assertThatThrownBy(() -> jdbc.sql(forbidden).query().listOfRows())
              .as("foreign role must be denied: %s", forbidden)
              .hasStackTraceContaining("permission denied");
        }
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreignRole);
      }
    }
  }

  @Test
  void aDatabaseWithNoBackfillRoleStillMigratesCleanlyAndV005GrantsAreSafeNoOps() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      assertThat(
              jdbc.sql(
                      "SELECT count(*)::int FROM information_schema.tables"
                          + " WHERE table_schema = 'account_lifecycle' AND table_name = 'account_initialization_checkpoint'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);
      assertThat(
              jdbc.sql("SELECT count(*)::int FROM flyway_schema_history WHERE version = '005' AND success")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);
    }
  }
}
