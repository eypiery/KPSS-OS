package dev.kpssos.platform.learning;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import io.opentelemetry.api.OpenTelemetry;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The Learning bounded context (MIGRATION_ROADMAP §M17-§M20, Wave 7 W7-A; WAVE7_EXECUTION_BRIEF §2 T2 / T3).
 *
 * <p>{@code @Import}-ed by {@code PlatformApplication}, a sibling module in the SAME modular monolith — not a separate
 * deployable. Wired only when {@code kpss.platform.learning.datasource.jdbc-url} is present; a deployment without it is
 * unaffected — no bean, no readiness check, no connection. Disabled by default.
 *
 * <p>Its runtime datastore is a {@link ContextBoundDataSource} (context {@value #CONTEXT_NAME}): it authenticates as
 * the context's OWN non-privileged role ({@code kpss_learning_app}) and pins {@code search_path} to its OWN {@code
 * learning} schema. It NEVER injects the foundation {@code RuntimeDatabase} or a sibling context's datasource, and holds
 * NO grant on a sibling schema.
 *
 * <p>This module defines ONLY the {@code learning} datasource, the runtime privilege guard, the persistence probe and
 * the readiness check (T3). It registers no store, backfill or consumer bean: the composition root ({@code
 * dev.kpssos.platform.app.learning.LearningCompositionConfiguration}, W7-H) builds the JDBC stores, the backfill
 * service and runner (behind {@code kpss.platform.learning.backfill.enabled}, default false) and the cross-context
 * ports, binding the pool declared here by its explicit {@code @Qualifier("learningDataSource")}. The shadow consumer is
 * never wired in main (T12). NON-AUTHORITATIVE: progress-api stays the legacy writer; no HTTP route exists here.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "kpss.platform.learning.datasource", name = "jdbc-url")
@EnableConfigurationProperties(LearningProperties.class)
public class LearningModule {

  /** The {@link ContextBoundDataSource} context name of the runtime pool. */
  public static final String CONTEXT_NAME = "learning";

  /** The {@link ContextBoundDataSource} context name of the optional backfill pool (built by W7-H). */
  public static final String BACKFILL_CONTEXT_NAME = "learning-backfill";

  /** Builds a schema-pinned pool for one Learning datastore boundary (the runtime pool here; W7-H's backfill pool). */
  public static ContextBoundDataSource create(String contextName, LearningProperties.Datasource ds) {
    String schema = LearningSchema.requireCanonical(ds.schema());
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            contextName,
            ds.jdbcUrl(),
            schema,
            ds.username(),
            ds.password(),
            ds.maxPoolSize(),
            ds.connectTimeoutSeconds(),
            ds.socketTimeoutSeconds()));
  }

  @Bean(destroyMethod = "close")
  public ContextBoundDataSource learningDataSource(LearningProperties properties) {
    return create(CONTEXT_NAME, properties.datasource());
  }

  @Bean
  public LearningRuntimePrivilegeGuard learningRuntimePrivilegeGuard(
      @Qualifier("learningDataSource") ContextBoundDataSource learningDataSource, StructuredLogger structuredLogger) {
    return new LearningRuntimePrivilegeGuard(learningDataSource, structuredLogger, LearningRuntimePrivilegeGuard.Boundary.RUNTIME);
  }

  @Bean
  public LearningPersistenceProbe learningPersistenceProbe(
      @Qualifier("learningDataSource") ContextBoundDataSource learningDataSource, StructuredLogger structuredLogger, OpenTelemetry openTelemetry) {
    return new LearningPersistenceProbe(learningDataSource, structuredLogger, openTelemetry);
  }

  @Bean
  public LearningReadinessCheck learningReadinessCheck(LearningPersistenceProbe learningPersistenceProbe) {
    return new LearningReadinessCheck(learningPersistenceProbe);
  }
}
