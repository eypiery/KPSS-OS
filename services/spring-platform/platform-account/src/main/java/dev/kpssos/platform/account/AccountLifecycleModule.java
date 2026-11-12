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
 * schema — a binding that {@link AccountLifecycleSchema} makes impossible to redirect by
 * configuration (W2-B — W2_B_SCHEMA_CONFIGURATION_CONFLICT). It NEVER injects the foundation
 * {@code RuntimeDatabase}, its JDBC URL may not carry a credential / security override
 * (W2-B — W2_B_JDBC_IDENTITY_PRECEDENCE_CONFLICT), and it holds NO grant on a sibling schema.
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
    // The context is IMMUTABLY bound to its own schema — external config may not rebind it to
    // `public` / a sibling context / a valid-but-wrong decoy. A mismatch fails closed here,
    // during context refresh, before the datasource (or readiness) can become usable.
    String schema = AccountLifecycleSchema.requireCanonical(ds.schema());
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "account-lifecycle",
            ds.jdbcUrl(),
            schema,
            ds.username(),
            ds.password(),
            ds.maxPoolSize(),
            ds.connectTimeoutSeconds(),
            ds.socketTimeoutSeconds()));
  }

  /**
   * Deterministic runtime-privilege gate — runs just after the foundation migration gate at
   * startup: (re-)provisions the runtime role to its least-privilege baseline whichever
   * install ordering happened, then FAILS CLOSED (aborts startup) if it is still not usable
   * OR is over-broad (W2-B — W2_B_PROVISIONING_ORDER_CONFLICT). Never a silent unusable /
   * over-privileged runtime.
   */
  @Bean
  public AccountLifecycleRuntimePrivilegeGuard accountLifecycleRuntimePrivilegeGuard(
      ContextBoundDataSource accountLifecycleDataSource, StructuredLogger structuredLogger) {
    return new AccountLifecycleRuntimePrivilegeGuard(accountLifecycleDataSource, structuredLogger);
  }

  @Bean
  public AccountStandingRepository accountStandingRepository(ContextBoundDataSource accountLifecycleDataSource) {
    return new PostgresAccountStandingRepository(accountLifecycleDataSource.dataSource());
  }

  /**
   * W4-G — the owner's materialization-eligibility query ("may this learner be materialized into a derived store?"). A
   * read-only seam over the SAME {@code accountStandingRepository} and the one explicit owner policy; it is wired
   * exactly where the authoritative Account Lifecycle datasource is wired and nowhere else, so a deployment that does
   * not run Account Lifecycle has neither the query nor (in platform-app) its route.
   */
  @Bean
  public MaterializationEligibilityQuery materializationEligibilityQuery(AccountStandingRepository accountStandingRepository) {
    return new MaterializationEligibilityQuery(accountStandingRepository, MaterializationEligibilityPolicy.standard());
  }

  /**
   * W2-OWN-5 (decided 2026-11-11 by delegated owner authority) — the validated deletion grace window (default 30 days).
   * Built at startup from {@code kpss.platform.account.deletion.grace-period-days}; an invalid value fails the binding and
   * aborts startup. No deletion command, sweep or scheduler is wired here: the cancel / terminate services stay
   * composition-absent and take this value when a later slice composes them.
   */
  @Bean
  public AccountDeletionGracePeriod accountDeletionGracePeriod(AccountLifecycleProperties properties) {
    return properties.deletion().gracePeriod();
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
