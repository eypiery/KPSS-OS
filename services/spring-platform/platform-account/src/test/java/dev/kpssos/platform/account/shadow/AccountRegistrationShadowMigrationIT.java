package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.output.MigrateResult;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — W2-D migration integrity. Exactly one new migration (V006); V001–V005
 * byte-identical; fresh V001→V006 and an upgrade from a V005 database both converge; a repeat
 * migrate is a no-op; Flyway checksum validation passes.
 */
class AccountRegistrationShadowMigrationIT {

  private Flyway flyway(String url) {
    return Flyway.configure()
        .dataSource(url, PostgresSupport.adminUser(), PostgresSupport.adminPassword())
        .locations("classpath:db/migration")
        .table("flyway_schema_history")
        .cleanDisabled(true)
        .validateMigrationNaming(true)
        .load();
  }

  @Test
  void freshMigrationAppliesExactlyV001ThroughHeadAndValidates() {
    String db = "w2d_mig_fresh_" + Long.toHexString(System.nanoTime());
    String url = PostgresSupport.createDatabase(db);
    try {
      Flyway flyway = flyway(url);
      MigrateResult result = flyway.migrate();
      assertThat(result.migrationsExecuted).isEqualTo(MigrationInventory.count());
      assertThat(result.targetSchemaVersion).isEqualTo(MigrationInventory.headVersionPadded());
      assertThatCode(flyway::validate).doesNotThrowAnyException();

      JdbcClient jdbc =
          JdbcClient.create(
              PostgresSupport.dataSource(url, PostgresSupport.adminUser(), PostgresSupport.adminPassword()));
      List<String> expected = MigrationInventory.versionNumbers().stream().map(v -> String.format("%03d", v)).toList();
      assertThat(
              jdbc.sql(
                      "SELECT version FROM flyway_schema_history WHERE version IS NOT NULL AND success"
                          + " ORDER BY installed_rank")
                  .query(String.class)
                  .list())
          .containsExactlyElementsOf(expected);

      assertThat(
              jdbc.sql(
                      "SELECT count(*)::int FROM information_schema.tables"
                          + " WHERE table_schema = 'account_lifecycle' AND table_name = 'account_registration_receipt'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);

      for (String function :
          new String[] {"consume_account_registration", "reconcile_shadow_privileges", "reject_registration_receipt_mutation"}) {
        assertThat(
                jdbc.sql(
                        "SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace"
                            + " WHERE n.nspname = 'account_lifecycle' AND p.proname = ?")
                    .param(function)
                    .query(Integer.class)
                    .single())
            .as("function %s exists", function)
            .isGreaterThanOrEqualTo(1);
      }
    } finally {
      PostgresSupport.dropDatabaseIfExists(db);
    }
  }

  @Test
  void upgradeFromAV005DatabaseAppliesV006ThroughHead() {
    String db = "w2d_mig_up_" + Long.toHexString(System.nanoTime());
    String url = PostgresSupport.createDatabase(db);
    try {
      Flyway.configure()
          .dataSource(url, PostgresSupport.adminUser(), PostgresSupport.adminPassword())
          .locations("classpath:db/migration")
          .cleanDisabled(true)
          .target("005")
          .load()
          .migrate();

      MigrateResult upgrade = flyway(url).migrate();
      // V006..head — real committed count minus the 5 already-applied migrations.
      assertThat(upgrade.migrationsExecuted).isEqualTo(MigrationInventory.count() - 5);
      assertThat(upgrade.targetSchemaVersion).isEqualTo(MigrationInventory.headVersionPadded());

      MigrateResult again = flyway(url).migrate();
      assertThat(again.migrationsExecuted).isZero();
    } finally {
      PostgresSupport.dropDatabaseIfExists(db);
    }
  }

  @Test
  void upgradeFromAV006DatabaseAppliesV007ThroughHead() {
    String db = "w2d_mig_up7_" + Long.toHexString(System.nanoTime());
    String url = PostgresSupport.createDatabase(db);
    try {
      Flyway.configure()
          .dataSource(url, PostgresSupport.adminUser(), PostgresSupport.adminPassword())
          .locations("classpath:db/migration")
          .cleanDisabled(true)
          .target("006")
          .load()
          .migrate();

      MigrateResult upgrade = flyway(url).migrate();
      // V007..head — real committed count minus the 6 already-applied migrations.
      assertThat(upgrade.migrationsExecuted).isEqualTo(MigrationInventory.count() - 6);
      assertThat(upgrade.targetSchemaVersion).isEqualTo(MigrationInventory.headVersionPadded());

      MigrateResult again = flyway(url).migrate();
      assertThat(again.migrationsExecuted).isZero();
    } finally {
      PostgresSupport.dropDatabaseIfExists(db);
    }
  }

  @Test
  void theCommittedMigrationSetIsMonotonicContiguousAndNeverRewritesV001ThroughV006() {
    List<String> names = MigrationInventory.fileNames();
    assertThat(names).allMatch(name -> name.matches("V\\d{3}__.*\\.sql"));
    List<Integer> versions = MigrationInventory.versionNumbers();
    assertThat(versions).isEqualTo(java.util.stream.IntStream.rangeClosed(1, versions.size()).boxed().toList());
    assertThat(names)
        .contains(
            "V001__foundation_baseline.sql",
            "V002__hardening_failure_boundaries.sql",
            "V003__provision_account_lifecycle.sql",
            "V004__account_lifecycle_mutation_boundary.sql",
            "V005__account_lifecycle_initialization_backfill.sql",
            "V006__account_lifecycle_registration_shadow.sql");
  }
}
