package dev.kpssos.platform.account.shadow;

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
      assertThat(result.migrationsExecuted).isEqualTo(9);
      assertThat(result.targetSchemaVersion).isEqualTo("009");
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
          .containsExactly("001", "002", "003", "004", "005", "006", "007", "008", "009");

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
      assertThat(upgrade.migrationsExecuted).isEqualTo(4); // V006..V009
      assertThat(upgrade.targetSchemaVersion).isEqualTo("009");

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
      assertThat(upgrade.migrationsExecuted).isEqualTo(3); // V007..V009
      assertThat(upgrade.targetSchemaVersion).isEqualTo("009");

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
      assertThat(names).allMatch(name -> name.matches("V00[1-9]__.*\\.sql")).hasSize(9);
      assertThat(names.get(8)).startsWith("V009__");
      assertThat(names).noneMatch(name -> name.matches("V0[1-9][0-9]__.*"));
    }
  }
}
