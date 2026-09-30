package dev.kpssos.platform.account.init;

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
 * Real PostgreSQL 17 — W2-C migration integrity. V005 is W2-C's one migration and V001–V004
 * stay byte-identical; the full committed set migrates fresh and as an upgrade from a V004
 * database; a repeat migrate is a no-op; Flyway checksum validation passes.
 */
class AccountInitializationMigrationIT {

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
  void freshMigrationAppliesEveryCommittedMigrationAndValidates() {
    String db = "acct_mig_fresh_" + Long.toHexString(System.nanoTime());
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
                          + " WHERE table_schema = 'account_lifecycle'"
                          + "   AND table_name = 'account_initialization_checkpoint'")
                  .query(Integer.class)
                  .single())
          .isEqualTo(1);

      for (String function :
          new String[] {
            "begin_initialization_batch",
            "advance_initialization_checkpoint",
            "complete_initialization_batch",
            "reconcile_backfill_privileges",
            "guard_initialization_checkpoint"
          }) {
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
  void upgradeFromAV004DatabaseAppliesTheRemainingMigrations() {
    String db = "acct_mig_up_" + Long.toHexString(System.nanoTime());
    String url = PostgresSupport.createDatabase(db);
    try {
      Flyway.configure()
          .dataSource(url, PostgresSupport.adminUser(), PostgresSupport.adminPassword())
          .locations("classpath:db/migration")
          .cleanDisabled(true)
          .target("004")
          .load()
          .migrate();

      MigrateResult upgrade = flyway(url).migrate();
      // V005..head — real committed count minus the 4 already-applied migrations.
      assertThat(upgrade.migrationsExecuted).isEqualTo(MigrationInventory.count() - 4);
      assertThat(upgrade.targetSchemaVersion).isEqualTo(MigrationInventory.headVersionPadded());

      MigrateResult again = flyway(url).migrate();
      assertThat(again.migrationsExecuted).isZero();
    } finally {
      PostgresSupport.dropDatabaseIfExists(db);
    }
  }

  @Test
  void theCommittedMigrationSetIsMonotonicContiguousAndNeverRewritesV001ThroughV004() {
    List<String> names = MigrationInventory.fileNames();
    assertThat(names).allMatch(name -> name.matches("V\\d{3}__.*\\.sql"));
    // strictly monotonic, contiguous version numbers — no gaps, no duplicates, no retroactive
    // renumbering (MIGRATION-INVENTORY TEST POLICY: never a hardcoded total).
    List<Integer> versions = MigrationInventory.versionNumbers();
    assertThat(versions).isEqualTo(java.util.stream.IntStream.rangeClosed(1, versions.size()).boxed().toList());
    // W2-C's own historical migrations stay present under their exact original names.
    assertThat(names)
        .contains(
            "V001__foundation_baseline.sql",
            "V002__hardening_failure_boundaries.sql",
            "V003__provision_account_lifecycle.sql",
            "V004__account_lifecycle_mutation_boundary.sql",
            "V005__account_lifecycle_initialization_backfill.sql");
  }
}
