package dev.kpssos.platform.foundation.outbox;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.PostgresJdbcUrlSafety;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Wires the outbox/relay convention only when a backbone database is configured. The
 * running API does NOT need the relay (a relay is its own deployable, §DP36) — the
 * integration tests construct {@link OutboxRelay} / {@link PostgresEventBackbone} directly
 * against disposable databases.
 *
 * <p>The backbone pool is NOT a default autowire candidate ({@code defaultCandidate = false}): it is
 * injected only where it is asked for by its qualifier {@value #BACKBONE_DATA_SOURCE}. Before
 * WAVE6_EXECUTION_BRIEF §7 R1-6(a) it was a plain {@code HikariDataSource} bean, so Spring Boot's
 * {@code DataSourceAutoConfiguration} ({@code @ConditionalOnMissingBean(DataSource.class)}) backed
 * off whenever {@code kpss.platform.backbone.jdbc-url} was set, and the backbone pool silently became
 * THE runtime pool (migration gate, transaction manager, runtime queries). Spring Boot 3.4+ bean
 * conditions ignore non-default candidates, so the runtime pool is auto-configured beside it.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "kpss.platform.backbone", name = "jdbc-url")
public class OutboxConfig {

  /** Bean name and qualifier of the backbone pool. */
  public static final String BACKBONE_DATA_SOURCE = "backboneDataSource";

  @Bean(name = BACKBONE_DATA_SOURCE, destroyMethod = "close", defaultCandidate = false)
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
  public EventBackbone eventBackbone(
      @Qualifier(BACKBONE_DATA_SOURCE) DataSource backboneDataSource,
      ObjectMapper objectMapper,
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
