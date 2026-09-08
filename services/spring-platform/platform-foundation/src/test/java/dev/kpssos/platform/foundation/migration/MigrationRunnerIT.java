package dev.kpssos.platform.foundation.migration;

import static org.assertj.core.api.Assertions.assertThat;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.health.MigrationReadinessCheck;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Real PostgreSQL 17 — the migration runner discipline (§DP30). */
class MigrationRunnerIT {

  private String dbName;
  private HikariDataSource dataSource;
  private JdbcClient jdbc;

  @BeforeEach
  void setUp() {
    dbName = "mig_" + Long.toHexString(System.nanoTime());
    String url = PostgresSupport.createDatabase(dbName);
    dataSource = PostgresSupport.dataSource(url, PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    jdbc = JdbcClient.create(dataSource);
  }

  @AfterEach
  void tearDown() {
    dataSource.close();
    PostgresSupport.dropDatabaseIfExists(dbName);
  }

  private PlatformMigrationRunner runner(String locations, boolean failClosed) {
    FoundationProperties.Migration d = FoundationProperties.Migration.defaults();
    return new PlatformMigrationRunner(
        new MigrationDataSource(dataSource, false),
        new FoundationProperties.Migration(
            true, failClosed, locations, d.statementTimeout(), d.lockTimeout(), d.lockRetryCount(), null,
            d.connectTimeout(), d.socketTimeout()));
  }

  @Test
  void freshMigrationSucceedsAndSecondRunNoOps() {
    PlatformMigrationRunner runner = runner("db/testmig_ok", true);

    MigrationOutcome first = runner.migrate();
    assertThat(first.status()).isEqualTo(MigrationOutcome.Status.UP_TO_DATE);
    assertThat(first.migrationsApplied()).isEqualTo(2);
    assertThat(first.currentVersion()).endsWith("2");

    MigrationOutcome second = runner.migrate();
    assertThat(second.status()).isEqualTo(MigrationOutcome.Status.UP_TO_DATE);
    assertThat(second.migrationsApplied()).isEqualTo(0);
  }

  @Test
  void migrationHistoryIsQueryable() {
    runner("db/testmig_ok", true).migrate();
    List<Map<String, Object>> history =
        jdbc.sql("SELECT version, success FROM flyway_schema_history WHERE version IS NOT NULL ORDER BY installed_rank")
            .query()
            .listOfRows();
    assertThat(history).hasSize(2);
    assertThat(history).allSatisfy(row -> assertThat(row.get("success")).isEqualTo(true));
  }

  @Test
  void failedMigrationIsVisibleStopsReadinessAndDoesNotDestroyData() {
    PlatformMigrationRunner runner = runner("db/testmig_bad", false);

    // V001 applies, seed a row.
    MigrationOutcome first = runner.migrate();
    // V002 is broken -> the whole run reports FAILED, but V001's effect + data survive.
    assertThat(first.status()).isEqualTo(MigrationOutcome.Status.FAILED);
    assertThat(runner.lastOutcome().healthy()).isFalse();

    jdbc.sql("INSERT INTO it_widget (name) VALUES ('keep-me')").update();

    MigrationOutcome retry = runner.migrate();
    assertThat(retry.status()).isEqualTo(MigrationOutcome.Status.FAILED);

    Long rows = jdbc.sql("SELECT count(*)::bigint FROM it_widget WHERE name = 'keep-me'").query(Long.class).single();
    assertThat(rows).isEqualTo(1L);

    // A MigrationReadinessCheck built on this runner reports down.
    MigrationReadinessCheck check = new MigrationReadinessCheck(runner);
    assertThat(check.check().healthy()).isFalse();
  }

  @Test
  void failClosedRunnerReportsFailedForTheStartupGate() {
    PlatformMigrationRunner runner = runner("db/testmig_bad", true);
    MigrationOutcome outcome = runner.migrate();
    assertThat(outcome.status()).isEqualTo(MigrationOutcome.Status.FAILED);
    assertThat(runner.failClosed()).isTrue();
    // The sanitized detail never carries a JDBC URL or a driver password.
    assertThat(outcome.detail()).doesNotContain("jdbc:postgresql");
    assertThat(outcome.detail().toLowerCase()).doesNotContain(PostgresSupport.adminPassword().toLowerCase());
  }
}
