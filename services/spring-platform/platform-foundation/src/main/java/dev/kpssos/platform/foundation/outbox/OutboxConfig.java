package dev.kpssos.platform.foundation.outbox;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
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
    HikariConfig config = new HikariConfig();
    config.setJdbcUrl(backbone.jdbcUrl());
    config.setUsername(backbone.username());
    config.setPassword(backbone.password());
    config.setPoolName("kpss-platform-backbone");
    config.setMaximumPoolSize(4);
    config.setConnectionTimeout(5_000);
    // R2D — a driver socket read/write bound so a dead connection cannot hang a publish
    // even before statement_timeout can fire. pgjdbc reads this in SECONDS.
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
