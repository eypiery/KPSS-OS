package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the canonical W2-A AccountStanding vocabulary is
 * {@code active / suspended / pending_deletion / terminated}, END TO END
 * (Wave 2 W2-B orchestration blocker — W2_B_CANONICAL_STANDING_STATE_DRIFT). There is NO
 * {@code LOCKED} / {@code DECOMMISSIONED} anywhere in this lineage; this locks that forward.
 */
class AccountStandingStateModelIT {

  private static final List<String> CANONICAL = List.of("active", "suspended", "pending_deletion", "terminated");

  @Test
  void theGeneratedNeutralEnumIsExactlyTheCanonicalFour() {
    assertThat(Arrays.stream(AccountStandingState.values()).map(AccountStandingState::wireValue).collect(Collectors.toList()))
        .containsExactlyInAnyOrderElementsOf(CANONICAL);
  }

  @Test
  void theV003CheckConstraintEnumeratesExactlyTheCanonicalFour() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String def =
          jdbc.sql(
                  "SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c"
                      + " JOIN pg_class t ON t.oid = c.conrelid"
                      + " JOIN pg_namespace n ON n.oid = t.relnamespace"
                      + " WHERE n.nspname = 'account_lifecycle' AND t.relname = 'account_standing'"
                      + "   AND c.conname = 'chk_account_standing_state'")
              .query(String.class)
              .single();
      for (String s : CANONICAL) {
        assertThat(def).contains("'" + s + "'");
      }
      assertThat(def.toLowerCase()).doesNotContain("locked").doesNotContain("decommission");
    }
  }

  @Test
  void nonCanonicalStandingValuesAreRejectedByTheDatabase() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migratedWithoutRuntimeRole()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      for (String bad : List.of("LOCKED", "DECOMMISSIONED", "locked", "decommissioned", "ACTIVE", "deleted")) {
        assertThatThrownBy(
                () ->
                    jdbc.sql(
                            "INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (gen_random_uuid(), ?)")
                        .param(bad)
                        .update())
            .as("standing '%s'", bad)
            .hasStackTraceContaining("chk_account_standing_state");
      }
    }
  }

  @Test
  void everyCanonicalStandingRoundTripsThroughTheRepository() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated();
        var ds = p.runtimeDataSource()) {
      var repo = new PostgresAccountStandingRepository(ds.dataSource());
      var user = java.util.UUID.randomUUID();
      repo.bootstrapActive(user, "seed");
      long v = 0;
      for (AccountStandingState target : List.of(AccountStandingState.Suspended, AccountStandingState.Active)) {
        AccountStanding s = repo.applyTransition(user, v, target, "t");
        assertThat(s.standing()).isEqualTo(target);
        v = s.statusVersion();
      }
      // V014 (W2-OWN-1): pending_deletion / terminated round-trip through their dedicated primitives
      assertThat(AccountLifecycleSeeds.requestDeletion(ds.dataSource(), user).standing()).isEqualTo(AccountStandingState.PendingDeletion);
      assertThat(AccountLifecycleSeeds.terminate(ds.dataSource(), user).standing()).isEqualTo(AccountStandingState.Terminated);
      assertThat(repo.findByUserId(user).orElseThrow().statusVersion()).isEqualTo(v + 2);
      assertThat(repo.transitionsFor(user)).extracting(AccountStandingTransition::newStanding)
          .containsExactly(
              AccountStandingState.Active,
              AccountStandingState.Suspended,
              AccountStandingState.Active,
              AccountStandingState.PendingDeletion,
              AccountStandingState.Terminated);
    }
  }

  @Test
  void v004FailsTheMigrationIfAForkedSchemaEverCarriedANonCanonicalStanding() {
    // Migrate only to V003, drop V003's own CHECK, plant a non-canonical row, then run V004.
    String db = "acct_drift_" + Long.toHexString(System.nanoTime());
    String url = PostgresSupport.createDatabase(db);
    try {
      org.flywaydb.core.Flyway.configure()
          .dataSource(url, PostgresSupport.adminUser(), PostgresSupport.adminPassword())
          .locations("classpath:db/migration")
          .target("003")
          .cleanDisabled(true)
          .load()
          .migrate();

      JdbcClient jdbc =
          JdbcClient.create(PostgresSupport.dataSource(url, PostgresSupport.adminUser(), PostgresSupport.adminPassword()));
      jdbc.sql("ALTER TABLE account_lifecycle.account_standing DROP CONSTRAINT chk_account_standing_state").update();
      jdbc.sql("INSERT INTO account_lifecycle.account_standing (user_id, standing) VALUES (gen_random_uuid(), 'LOCKED')")
          .update();

      assertThatThrownBy(
              () ->
                  org.flywaydb.core.Flyway.configure()
                      .dataSource(url, PostgresSupport.adminUser(), PostgresSupport.adminPassword())
                      .locations("classpath:db/migration")
                      .cleanDisabled(true)
                      .load()
                      .migrate())
          .hasStackTraceContaining("non-canonical standing");

      // V004 did NOT record as successful
      assertThat(
              jdbc.sql("SELECT count(*)::int FROM flyway_schema_history WHERE version = '004' AND success")
                  .query(Integer.class)
                  .single())
          .isZero();
    } finally {
      PostgresSupport.dropDatabaseIfExists(db);
    }
  }
}
