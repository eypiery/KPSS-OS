package dev.kpssos.platform.foundation.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.migration.MigrationConfig;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/**
 * §M9.6 JDBC-URL timeout-precedence remediation — a JDBC URL cannot override the
 * foundation-owned finite {@code connectTimeout} / {@code socketTimeout}. The exact Codex
 * attack ({@code typed socketTimeout=2} + {@code URL ?socketTimeout=0}) is rejected BEFORE
 * any physical connection, for BOTH the dedicated migration path and the runtime path.
 * No Docker — the rejection happens at context creation, not after a socket wait.
 */
class JdbcUrlPrecedenceTest {

  private static final String HOST = "jdbc:postgresql://127.0.0.1:1/kpss_platform";

  // ---- DEDICATED migration URL (MigrationConfig, run-on-startup=true) ---------

  private FoundationProperties productionWithMigrationUrl(String migrationUrl) {
    FoundationProperties.Migration base = FoundationProperties.Migration.defaults();
    FoundationProperties.Migration migration =
        new FoundationProperties.Migration(
            true, true, "db/migration",
            base.statementTimeout(), base.lockTimeout(), base.lockRetryCount(),
            new FoundationProperties.MigrationDb(migrationUrl, "mig_user", "syn-pw"),
            // typed socketTimeout is finite (2s) — the URL must NOT be able to defeat it
            Duration.ofSeconds(2), Duration.ofSeconds(2));
    FoundationProperties b = dev.kpssos.platform.foundation.testsupport.TestProperties.foundation();
    return new FoundationProperties(
        b.serviceName(), b.serviceVersion(), "production", b.deploymentRole(),
        b.boundedContext(), b.auth(), b.workload(), migration, b.outbox(),
        b.backbone(), b.worker(), b.idempotency(), b.probe());
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        HOST + "?socketTimeout=0",
        HOST + "?connectTimeout=0",
        HOST + "?socketTimeout=0&connectTimeout=0",
        HOST + "?socketTimeout=2&socketTimeout=0",
        HOST + "?foo=bar&socketTimeout=0",
        HOST + "?socketTimeout=0&sslmode=disable",
      })
  void dedicatedMigrationUrlWithAReservedTimeoutFailsClosedBeforeAnyConnection(String migrationUrl) {
    MigrationConfig config = new MigrationConfig();
    long start = System.nanoTime();
    assertThatThrownBy(
            () -> config.migrationDataSourceHolder(productionWithMigrationUrl(migrationUrl), null))
        .isInstanceOf(PlatformConfigurationException.class)
        .hasMessageContaining("KPSS_PLATFORM_MIGRATION_DB_URL")
        .hasMessageContaining("kpss.platform.migration");
    long elapsedMs = (System.nanoTime() - start) / 1_000_000;
    assertThat(elapsedMs).as("no physical connection attempted").isLessThan(2_000);
  }

  @Test
  void dedicatedMigrationUrlWithoutAReservedTimeoutIsAccepted() {
    // A well-formed URL with only a harmless parameter — validation passes (the pool then
    // fails to connect to 127.0.0.1:1, which is a DIFFERENT, later failure, not our concern).
    MigrationConfig config = new MigrationConfig();
    assertThatThrownBy(
            () ->
                config.migrationDataSourceHolder(
                    productionWithMigrationUrl(HOST + "?ApplicationName=kpss-migrate"), null))
        .isNotInstanceOf(PlatformConfigurationException.class); // it's a pool-connect failure instead
  }

  // ---- RUNTIME URL (Spring Boot auto-configured DataSource) ------------------

  private final ApplicationContextRunner runtime =
      new ApplicationContextRunner()
          .withConfiguration(AutoConfigurations.of(DataSourceAutoConfiguration.class))
          .withUserConfiguration(DataSourceUrlSafetyConfig.class)
          .withPropertyValues(
              "spring.datasource.username=u",
              "spring.datasource.password=p",
              "spring.datasource.hikari.initialization-fail-timeout=-1",
              "spring.datasource.hikari.data-source-properties.connectTimeout=2",
              "spring.datasource.hikari.data-source-properties.socketTimeout=2");

  @ParameterizedTest
  @ValueSource(
      strings = {
        HOST + "?socketTimeout=0",
        HOST + "?connectTimeout=0",
        HOST + "?socketTimeout=0&connectTimeout=0",
        HOST + "?connectTimeout=2&connectTimeout=0",
        HOST + "?x=1&socketTimeout=0&y=2",
      })
  void runtimeDatasourceUrlWithAReservedTimeoutFailsClosedBeforeThePoolIsUsable(String url) {
    runtime
        .withPropertyValues("spring.datasource.url=" + url)
        .run(
            ctx -> {
              assertThat(ctx).hasFailed();
              assertThat(ctx.getStartupFailure())
                  .rootCause()
                  .isInstanceOf(PlatformConfigurationException.class)
                  .hasMessageContaining("KPSS_PLATFORM_DB_URL");
            });
  }

  @Test
  void runtimeDatasourceUrlWithoutAReservedTimeoutStartsCleanly() {
    runtime
        .withPropertyValues("spring.datasource.url=" + HOST + "?ApplicationName=kpss&sslmode=disable")
        .run(
            ctx -> {
              assertThat(ctx).hasNotFailed();
              assertThat(ctx).hasBean("dataSource");
            });
  }
}
