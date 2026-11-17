package dev.kpssos.platform.foundation.outbox;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import dev.kpssos.platform.foundation.testsupport.TestProperties;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.jdbc.DataSourceAutoConfiguration;
import org.springframework.boot.autoconfigure.jdbc.DataSourceTransactionManagerAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * WAVE6_EXECUTION_BRIEF §7 R1-6(a): with {@code kpss.platform.backbone.jdbc-url} set, the runtime {@link DataSource} is
 * still Spring Boot's AUTO-CONFIGURED runtime pool ({@code spring.datasource.*}), and the backbone pool exists beside it
 * only for the consumer that asks for it by qualifier ({@link OutboxConfig#eventBackbone}).
 *
 * <p>Before the fix {@code OutboxConfig.backboneDataSource} was a plain {@code HikariDataSource} bean, so {@code
 * DataSourceAutoConfiguration}'s {@code @ConditionalOnMissingBean(DataSource.class)} backed off and the backbone pool
 * silently became the runtime pool (migration gate, transaction manager, runtime queries all on the backbone
 * database). Real PostgreSQL 17, two fresh databases, the actual {@link OutboxConfig} and the actual Spring Boot
 * auto-configurations.
 */
class BackboneDataSourceIsNotTheRuntimePoolIT {

  private String runtimeDb;
  private String backboneDb;
  private String runtimeUrl;
  private String backboneUrl;

  @BeforeEach
  void createDatabases() {
    String suffix = Long.toHexString(System.nanoTime());
    runtimeDb = "w6rfix_runtime_" + suffix;
    backboneDb = "w6rfix_backbone_" + suffix;
    runtimeUrl = PostgresSupport.createDatabase(runtimeDb);
    backboneUrl = PostgresSupport.createDatabase(backboneDb);
  }

  @AfterEach
  void dropDatabases() {
    PostgresSupport.dropDatabaseIfExists(runtimeDb);
    PostgresSupport.dropDatabaseIfExists(backboneDb);
  }

  /** Records which {@link DataSource} a plain, unqualified {@code DataSource} parameter resolves to. */
  record PlainDataSourceConsumer(DataSource dataSource) {}

  /** The source-side outbox store {@link OutboxConfig#outboxRelay} needs, on the (unqualified) runtime pool. */
  @org.springframework.context.annotation.Configuration(proxyBeanMethods = false)
  static class RuntimeOutboxStore {
    @org.springframework.context.annotation.Bean
    OutboxStore outboxStore(DataSource dataSource, ObjectMapper objectMapper) {
      return new OutboxStore(JdbcClient.create(dataSource), objectMapper);
    }
  }

  private FoundationProperties propsWithBackbone() {
    FoundationProperties b = TestProperties.foundation();
    return new FoundationProperties(
        b.serviceName(), b.serviceVersion(), b.environment(), b.deploymentRole(), b.boundedContext(),
        b.auth(), b.workload(), b.migration(), b.outbox(),
        new FoundationProperties.Backbone(backboneUrl, PostgresSupport.adminUser(), PostgresSupport.adminPassword()),
        b.worker(), b.idempotency(), b.probe());
  }

  private ApplicationContextRunner context() {
    return new ApplicationContextRunner()
        .withConfiguration(
            AutoConfigurations.of(DataSourceAutoConfiguration.class, DataSourceTransactionManagerAutoConfiguration.class))
        .withUserConfiguration(OutboxConfig.class, RuntimeOutboxStore.class)
        .withPropertyValues(
            "spring.datasource.url=" + runtimeUrl,
            "spring.datasource.username=" + PostgresSupport.adminUser(),
            "spring.datasource.password=" + PostgresSupport.adminPassword(),
            "kpss.platform.backbone.jdbc-url=" + backboneUrl)
        .withBean(FoundationProperties.class, this::propsWithBackbone)
        .withBean(ObjectMapper.class, ObjectMapper::new)
        .withBean(StructuredLogger.class, TestLoggers::noop)
        .withBean(PlainDataSourceConsumer.class);
  }

  @Test
  void withTheBackboneConfiguredTheRuntimeDataSourceIsStillTheAutoConfiguredRuntimePool() {
    context()
        .run(
            ctx -> {
              assertThat(ctx).hasNotFailed();

              // both pools exist, under their own names
              assertThat(ctx.getBeanNamesForType(DataSource.class))
                  .containsExactlyInAnyOrder("dataSource", OutboxConfig.BACKBONE_DATA_SOURCE);
              assertThat(
                      ((org.springframework.beans.factory.support.AbstractBeanDefinition)
                              ctx.getBeanFactory().getBeanDefinition(OutboxConfig.BACKBONE_DATA_SOURCE))
                          .isDefaultCandidate())
                  .as("the backbone pool is not a default autowire candidate")
                  .isFalse();

              // by type, THE DataSource is the auto-configured runtime pool on spring.datasource.*
              DataSource runtime = ctx.getBean(DataSource.class);
              assertThat(runtime).isSameAs(ctx.getBean("dataSource"));
              assertThat(runtime).isInstanceOf(HikariDataSource.class);
              assertThat(((HikariDataSource) runtime).getJdbcUrl()).isEqualTo(runtimeUrl);
              assertThat(((HikariDataSource) runtime).getPoolName()).isNotEqualTo("kpss-platform-backbone");
              assertThat(currentDatabase(runtime)).isEqualTo(runtimeDb);
              assertThat(ctx.getBean(PlainDataSourceConsumer.class).dataSource())
                  .as("an unqualified DataSource parameter resolves to the runtime pool")
                  .isSameAs(runtime);
              assertThat(ctx.getBean(HikariDataSource.class))
                  .as("even an unqualified HikariDataSource lookup resolves to the runtime pool")
                  .isSameAs(runtime);

              // the transaction manager is on the runtime pool
              PlatformTransactionManager tx = ctx.getBean(PlatformTransactionManager.class);
              assertThat(tx).isInstanceOf(JdbcTransactionManager.class);
              assertThat(((JdbcTransactionManager) tx).getDataSource()).isSameAs(runtime);

              // the backbone pool targets the backbone database...
              HikariDataSource backbone = ctx.getBean(OutboxConfig.BACKBONE_DATA_SOURCE, HikariDataSource.class);
              assertThat(backbone).isNotSameAs(runtime);
              assertThat(backbone.getPoolName()).isEqualTo("kpss-platform-backbone");
              assertThat(currentDatabase(backbone)).isEqualTo(backboneDb);

              // ...and the event backbone (the qualified consumer) writes there, never into the runtime database
              EventBackbone eventBackbone = ctx.getBean(EventBackbone.class);
              assertThat(eventBackbone).isInstanceOf(PostgresEventBackbone.class);
              ((PostgresEventBackbone) eventBackbone).ensureSchema();
              assertThat(((PostgresEventBackbone) eventBackbone).count()).isZero();
              assertThat(hasBackboneTable(backbone)).as("platform_event_backbone in the backbone database").isTrue();
              assertThat(hasBackboneTable(runtime)).as("no platform_event_backbone in the runtime database").isFalse();
            });
    assertThat(PostgresSupport.lingeringSessions(runtimeDb)).isZero();
    assertThat(PostgresSupport.lingeringSessions(backboneDb)).isZero();
  }

  private static String currentDatabase(DataSource ds) throws Exception {
    try (Connection c = ds.getConnection(); Statement s = c.createStatement(); ResultSet rs = s.executeQuery("SELECT current_database()")) {
      rs.next();
      return rs.getString(1);
    }
  }

  private static boolean hasBackboneTable(DataSource ds) throws Exception {
    return JdbcClient.create(ds)
        .sql("SELECT to_regclass('public.platform_event_backbone') IS NOT NULL")
        .query(Boolean.class)
        .single();
  }
}
