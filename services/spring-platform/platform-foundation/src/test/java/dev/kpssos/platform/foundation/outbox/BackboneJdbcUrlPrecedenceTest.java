package dev.kpssos.platform.foundation.outbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.SilentTcpEndpoint;
import dev.kpssos.platform.foundation.testsupport.TestProperties;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/**
 * §M9.6 event-backbone JDBC-URL timeout-precedence remediation — a backbone JDBC URL cannot
 * override the foundation-owned finite {@code connectTimeout} / {@code socketTimeout}. The
 * exact Codex attack ({@code typed backboneSocketTimeout=2} + URL {@code ?socketTimeout=0})
 * is rejected BEFORE any physical connection, using the SAME
 * {@link dev.kpssos.platform.foundation.persistence.PostgresJdbcUrlSafety} primitive already
 * guarding the dedicated migration URL and the runtime URL. No Docker — every attack points
 * at a local {@link SilentTcpEndpoint} and asserts it never accepted a connection.
 */
class BackboneJdbcUrlPrecedenceTest {

  private FoundationProperties propsWithBackbone(
      String jdbcUrl, String user, String password, Duration connectTimeout, Duration socketTimeout) {
    FoundationProperties b = TestProperties.foundation();
    FoundationProperties.Outbox base = b.outbox();
    FoundationProperties.Outbox outbox =
        new FoundationProperties.Outbox(
            base.relayBatchSize(), base.publishTimeout(), base.sourceStatementTimeout(),
            base.sourceLockTimeout(), base.sourceTransactionTimeout(),
            base.backboneStatementTimeout(), base.backboneLockTimeout(),
            connectTimeout, socketTimeout);
    return new FoundationProperties(
        b.serviceName(), b.serviceVersion(), b.environment(), b.deploymentRole(), b.boundedContext(),
        b.auth(), b.workload(), b.migration(), outbox,
        new FoundationProperties.Backbone(jdbcUrl, user, password),
        b.worker(), b.idempotency(), b.probe());
  }

  private FoundationProperties propsWithBackbone(String jdbcUrl) {
    // typed backboneSocketTimeout = 2s — the URL must NOT be able to defeat it
    return propsWithBackbone(jdbcUrl, "bb_user", "syn-backbone-pw", Duration.ofSeconds(2), Duration.ofSeconds(2));
  }

  // ---- R7/R8/R9/R10/R11 — the exact attack and its variants, before any network I/O -----

  @ParameterizedTest
  @ValueSource(
      strings = {
        "?socketTimeout=0",
        "?connectTimeout=0",
        "?socketTimeout=0&connectTimeout=0",
        "?connectTimeout=0&socketTimeout=0",
        "?socketTimeout=2&socketTimeout=0", // duplicate — later value would win in pgjdbc
        "?socketTimeout=0&socketTimeout=2", // reverse duplicate
        "?connectTimeout=2&connectTimeout=0",
        "?connectTimeout=0&connectTimeout=2",
        "?foo=1&socketTimeout=0", // parameter position — reserved key last
        "?socketTimeout=0&foo=1", // parameter position — reserved key first
        "?foo=1&connectTimeout=0&bar=2", // parameter position — reserved key in the middle
      })
  void backboneUrlWithAReservedTimeoutIsRejectedBeforeAnyNetworkIO(String querySuffix) {
    try (SilentTcpEndpoint dead = SilentTcpEndpoint.start()) {
      OutboxConfig config = new OutboxConfig();
      FoundationProperties props = propsWithBackbone(dead.jdbcUrl("kpss_platform_backbone") + querySuffix);

      assertThatThrownBy(() -> config.backboneDataSource(props))
          .isInstanceOf(PlatformConfigurationException.class)
          .hasMessageContaining("KPSS_PLATFORM_BACKBONE_JDBC_URL")
          .hasMessageContaining("kpss.platform.outbox.backbone-connect-timeout");

      // R7/R8 — the listener never accepted a single connection: rejection happened before
      // HikariDataSource construction, not merely before a query.
      assertThat(dead.acceptedConnectionCount()).as("no physical connection attempted").isZero();
    }
  }

  // ---- R12 — safe, unrelated URL parameters remain usable ------------------------------

  @Test
  void backboneUrlWithoutAReservedTimeoutIsAccepted() {
    try (SilentTcpEndpoint dead = SilentTcpEndpoint.start()) {
      OutboxConfig config = new OutboxConfig();
      FoundationProperties props =
          propsWithBackbone(
              dead.jdbcUrl("kpss_platform_backbone")
                  + "?ApplicationName=kpss-backbone&currentSchema=public&sslmode=disable&tcpKeepAlive=true&prepareThreshold=0");

      // Validation passes — Hikari then eagerly tries to connect to the accept-and-stall
      // endpoint and fails (bounded by the typed 2s connect/socket timeouts). That is a
      // DIFFERENT, later failure — never our PlatformConfigurationException — and proves the
      // URL was not the thing rejected.
      assertThatThrownBy(() -> config.backboneDataSource(props)).isNotInstanceOf(PlatformConfigurationException.class);
    }
  }

  // ---- R13 — the error never leaks the URL, host, db, username or password -------------

  @Test
  void theBackboneConfigurationErrorLeaksNoUrlUsernameOrPassword() {
    try (SilentTcpEndpoint dead = SilentTcpEndpoint.start()) {
      OutboxConfig config = new OutboxConfig();
      FoundationProperties props =
          propsWithBackbone(
              dead.jdbcUrl("kpss_platform_backbone") + "?socketTimeout=0",
              "bb_admin",
              "hunter2-backbone",
              Duration.ofSeconds(2),
              Duration.ofSeconds(2));

      assertThatThrownBy(() -> config.backboneDataSource(props))
          .isInstanceOf(PlatformConfigurationException.class)
          .satisfies(
              e -> {
                String msg = e.getMessage();
                assertThat(msg).contains("socketTimeout");
                assertThat(msg).doesNotContain("hunter2-backbone");
                assertThat(msg).doesNotContain("bb_admin");
                assertThat(msg).doesNotContain("jdbc:postgresql://");
              });
    }
  }

  // ---- R20 — the ACTUAL conditionally-enabled Spring context fails closed --------------

  private final ApplicationContextRunner backboneContext =
      new ApplicationContextRunner()
          .withConfiguration(AutoConfigurations.of(DataSourceAutoConfiguration.class))
          .withUserConfiguration(OutboxConfig.class);

  @ParameterizedTest
  @ValueSource(strings = {"?socketTimeout=0", "?connectTimeout=0"})
  void backboneApplicationContextFailsClosedOnAReservedTimeoutUrl(String querySuffix) {
    String url = "jdbc:postgresql://127.0.0.1:1/kpss_platform_backbone" + querySuffix;
    backboneContext
        .withPropertyValues("kpss.platform.backbone.jdbc-url=" + url)
        .withBean(FoundationProperties.class, () -> propsWithBackbone(url))
        .run(
            ctx -> {
              assertThat(ctx).hasFailed();
              assertThat(ctx.getStartupFailure())
                  .rootCause()
                  .isInstanceOf(PlatformConfigurationException.class)
                  .hasMessageContaining("KPSS_PLATFORM_BACKBONE_JDBC_URL");
              assertThat(ctx.getStartupFailure().getMessage()).doesNotContain("127.0.0.1:1");
            });
  }

  @Test
  void backboneApplicationContextIsAbsentWhenNoBackboneUrlIsConfigured() {
    // §M9.6 fence: the backbone/relay beans are ONLY created when kpss.platform.backbone.jdbc-url
    // is present. Absent -> OutboxConfig's @ConditionalOnProperty keeps the whole bean group out
    // of the context; startup never even reaches the URL-safety check.
    new ApplicationContextRunner()
        .withUserConfiguration(OutboxConfig.class)
        .withBean(FoundationProperties.class, TestProperties::foundation)
        .run(
            ctx -> {
              assertThat(ctx).hasNotFailed();
              assertThat(ctx).doesNotHaveBean(HikariDataSource.class);
            });
  }
}
