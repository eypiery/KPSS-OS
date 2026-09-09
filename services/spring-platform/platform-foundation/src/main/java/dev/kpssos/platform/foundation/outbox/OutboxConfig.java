package dev.kpssos.platform.foundation.outbox;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.PostgresJdbcUrlSafety;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Wires the outbox/relay convention only when a backbone database is configured. The
 * running API does NOT need the relay (a relay is its own deployable, §DP36) — the
 * integration tests construct {@link OutboxRelay} / {@link PostgresEventBackbone} directly
 * against disposable databases.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "kpss.platform.backbone", name = "jdbc-url")
public class OutboxConfig {

  @Bean(destroyMethod = "close")
  public HikariDataSource backboneDataSource(FoundationProperties properties) {
    FoundationProperties.Backbone backbone = properties.backbone();
    // §M9.6 event-backbone JDBC-URL timeout-precedence — a URL-embedded connect/socket
    // timeout has higher pgjdbc precedence than the driver properties set below and could
    // restore socketTimeout=0 / connectTimeout=0. Reject it BEFORE the pool (and any
    // physical connection) exists — the same primitive already guards the dedicated
    // migration URL (MigrationConfig) and the runtime URL (DataSourceUrlSafetyConfig).
    PostgresJdbcUrlSafety.requireNoReservedTimeoutProperties(
        backbone.jdbcUrl(),
        "kpss.platform.backbone.jdbc-url (env KPSS_PLATFORM_BACKBONE_JDBC_URL)",
        "kpss.platform.outbox.backbone-connect-timeout / .backbone-socket-timeout");
    HikariConfig config = new HikariConfig();
    config.setJdbcUrl(backbone.jdbcUrl());
    config.setUsername(backbone.username());
    config.setPassword(backbone.password());
    config.setPoolName("kpss-platform-backbone");
    config.setMaximumPoolSize(4);
    config.setConnectionTimeout(5_000);
    // R2D / §M9.6 — explicit FINITE client-side pgjdbc network read bounds, driver
    // properties distinct from Hikari's own pool-acquisition connectionTimeout above (which
    // cannot interrupt an in-progress physical socket read). pgjdbc's own connectTimeout
    // default is a driver-internal 10 s and socketTimeout defaults to 0 (infinite) — both
    // are made explicit here so the backbone pool's boundedness never depends on a driver
    // default. pgjdbc reads both in SECONDS.
    config.addDataSourceProperty(
        "connectTimeout", String.valueOf(properties.outbox().backboneConnectTimeoutSeconds()));
    config.addDataSourceProperty(
        "socketTimeout", String.valueOf(properties.outbox().backboneSocketTimeoutSeconds()));
    return new HikariDataSource(config);
  }

  @Bean
  public EventBackbone eventBackbone(HikariDataSource backboneDataSource, ObjectMapper objectMapper,
      FoundationProperties properties) {
    FoundationProperties.Outbox outbox = properties.outbox();
    return new PostgresEventBackbone(
        backboneDataSource,
        objectMapper,
        outbox.backboneStatementTimeoutMs(),
        outbox.backboneLockTimeoutMs(),
        outbox.backboneSocketTimeoutSeconds());
  }

  @Bean
  public OutboxRelay outboxRelay(
      OutboxStore outboxStore,
      EventBackbone eventBackbone,
      PlatformTransactionManager transactionManager,
      FoundationProperties properties) {
    return new OutboxRelay(outboxStore, eventBackbone, transactionManager, properties.outbox());
  }

  @Bean
  public RelayRunner relayRunner(
      OutboxRelay outboxRelay, StructuredLogger log, FoundationProperties properties) {
    return new RelayRunner(outboxRelay, log, properties.outbox().relayBatchSize());
  }
}
