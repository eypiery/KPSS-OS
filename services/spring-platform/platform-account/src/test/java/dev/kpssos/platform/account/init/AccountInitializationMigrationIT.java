package dev.kpssos.platform.account.init;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;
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
      assertThat(result.migrationsExecuted).isEqualTo(8);
      assertThat(result.targetSchemaVersion).isEqualTo("008");
      assertThatCode(flyway::validate).doesNotThrowAnyException();

      JdbcClient jdbc =
          JdbcClient.create(
              PostgresSupport.dataSource(url, PostgresSupport.adminUser(), PostgresSupport.adminPassword()));
      assertThat(
              jdbc.sql(
                      "SELECT version FROM flyway_schema_history WHERE version IS NOT NULL AND success"
                          + " ORDER BY installed_rank")
                  .query(String.class)
                  .list())
          .containsExactly("001", "002", "003", "004", "005", "006", "007", "008");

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
      assertThat(upgrade.migrationsExecuted).isEqualTo(4);
      assertThat(upgrade.targetSchemaVersion).isEqualTo("008");

      MigrateResult again = flyway(url).migrate();
      assertThat(again.migrationsExecuted).isZero();
    } finally {
      PostgresSupport.dropDatabaseIfExists(db);
    }
  }

  @Test
  void theCommittedMigrationSetIsExactlyV001ThroughHead() throws IOException {
    Path here = Path.of("").toAbsolutePath();
    Path migrations = null;
    for (Path candidate :
        List.of(
            here.resolve("../platform-foundation/src/main/resources/db/migration"),
            here.resolve("platform-foundation/src/main/resources/db/migration"))) {
      if (Files.isDirectory(candidate)) {
        migrations = candidate;
        break;
      }
    }
    assertThat(migrations).as("located the committed migration directory").isNotNull();

    try (Stream<Path> files = Files.list(migrations)) {
      List<String> names =
          files
              .map(path -> path.getFileName().toString())
              .filter(name -> name.startsWith("V") && name.endsWith(".sql"))
              .sorted()
              .toList();
      assertThat(names)
          .allMatch(name -> name.matches("V00[1-8]__.*\\.sql"))
          .hasSize(8);
      assertThat(names.get(7)).startsWith("V008__");
      assertThat(names).noneMatch(name -> name.matches("V00[9]__.*") || name.matches("V0[1-9][0-9]__.*"));
    }
  }
}
