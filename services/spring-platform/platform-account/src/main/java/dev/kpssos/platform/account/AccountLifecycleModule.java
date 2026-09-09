package dev.kpssos.platform.account;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import io.opentelemetry.api.OpenTelemetry;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The Account Lifecycle bounded context (MIGRATION_ROADMAP §M12 / §M28, Wave 2 W2-B).
 *
 * <p>{@code @Import}-ed by {@code PlatformApplication}. It is a sibling module in the SAME
 * modular monolith — not a separate Spring Boot application, not a separate deployable.
 *
 * <p>Wired only when {@code kpss.platform.account.datasource.jdbc-url} is present (the same
 * discipline the foundation uses for the event backbone). A foundation-only deployment or a
 * foundation integration test is unaffected — no bean, no readiness check.
 *
 * <p>Its datastore is a {@link ContextBoundDataSource}: it authenticates as the context's
 * OWN non-privileged role and pins {@code search_path} to its OWN {@code account_lifecycle}
 * schema. It NEVER injects the foundation {@code RuntimeDatabase} and holds NO grant on a
 * sibling schema.
 *
 * <p>W2-B scope: provisioning + persistence baseline + health/OTel only. NO account command
 * authority (no HTTP controller), NO authoritative {@code account.*} event producer, NO
 * Supabase Auth enumeration / backfill, NO cutover.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "kpss.platform.account.datasource", name = "jdbc-url")
@EnableConfigurationProperties(AccountLifecycleProperties.class)
public class AccountLifecycleModule {

  @Bean(destroyMethod = "close")
  public ContextBoundDataSource accountLifecycleDataSource(AccountLifecycleProperties properties) {
    AccountLifecycleProperties.Datasource ds = properties.datasource();
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "account-lifecycle",
            ds.jdbcUrl(),
            ds.schema(),
            ds.username(),
            ds.password(),
            ds.maxPoolSize(),
            ds.connectTimeoutSeconds(),
            ds.socketTimeoutSeconds()));
  }

  @Bean
  public AccountStandingRepository accountStandingRepository(ContextBoundDataSource accountLifecycleDataSource) {
    return new PostgresAccountStandingRepository(accountLifecycleDataSource.dataSource());
  }

  @Bean
  public AccountLifecyclePersistenceProbe accountLifecyclePersistenceProbe(
      ContextBoundDataSource accountLifecycleDataSource, StructuredLogger structuredLogger, OpenTelemetry openTelemetry) {
    return new AccountLifecyclePersistenceProbe(accountLifecycleDataSource, structuredLogger, openTelemetry);
  }

  @Bean
  public AccountLifecycleReadinessCheck accountLifecycleReadinessCheck(AccountLifecyclePersistenceProbe probe) {
    return new AccountLifecycleReadinessCheck(probe);
  }
}
