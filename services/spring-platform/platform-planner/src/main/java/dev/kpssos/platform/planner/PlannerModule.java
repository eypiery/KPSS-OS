package dev.kpssos.platform.planner;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import io.opentelemetry.api.OpenTelemetry;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The Planner bounded context (MIGRATION_ROADMAP §M21, Wave 8 W8-A; WAVE8_EXECUTION_BRIEF §2 T2 / T3).
 *
 * <p>{@code @Import}-ed by {@code PlatformApplication}, a sibling module in the SAME modular monolith — not a separate
 * deployable. Wired only when {@code kpss.platform.planner.datasource.jdbc-url} is present; a deployment without it is
 * unaffected — no bean, no readiness check, no connection. Disabled by default.
 *
 * <p>Its runtime datastore is a {@link ContextBoundDataSource} (context {@value #CONTEXT_NAME}): it authenticates as the
 * context's OWN non-privileged role ({@code kpss_planner_app}) and pins {@code search_path} to its OWN {@code planner}
 * schema. It NEVER injects the foundation {@code RuntimeDatabase} or a sibling context's datasource, and holds NO grant
 * on a sibling schema.
 *
 * <p>This module defines ONLY the {@code planner} datasource, the runtime privilege guard, the persistence probe and the
 * readiness check (T3). It registers no store, backfill or consumer bean: the composition root ({@code
 * dev.kpssos.platform.app.planner.PlannerCompositionConfiguration}, W8-H) builds the JDBC stores, the backfill and its
 * runner (behind {@code kpss.platform.planner.backfill.enabled}, default false) and the cross-context ports, binding the
 * pool declared here by its explicit {@code @Qualifier("plannerDataSource")}. The shadow consumer is never wired in main
 * (T12). NON-AUTHORITATIVE: planner-api stays the legacy writer; no HTTP route exists here.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "kpss.platform.planner.datasource", name = "jdbc-url")
@EnableConfigurationProperties(PlannerProperties.class)
public class PlannerModule {

  /** The {@link ContextBoundDataSource} context name of the runtime pool. */
  public static final String CONTEXT_NAME = "planner";

  /** The {@link ContextBoundDataSource} context name of the optional backfill pool (built by W8-H). */
  public static final String BACKFILL_CONTEXT_NAME = "planner-backfill";

  /** Builds a schema-pinned pool for one Planner datastore boundary (the runtime pool here; W8-H's backfill pool). */
  public static ContextBoundDataSource create(String contextName, PlannerProperties.Datasource ds) {
    String schema = PlannerSchema.requireCanonical(ds.schema());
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
  public ContextBoundDataSource plannerDataSource(PlannerProperties properties) {
    return create(CONTEXT_NAME, properties.datasource());
  }

  @Bean
  public PlannerRuntimePrivilegeGuard plannerRuntimePrivilegeGuard(
      @Qualifier("plannerDataSource") ContextBoundDataSource plannerDataSource, StructuredLogger structuredLogger) {
    return new PlannerRuntimePrivilegeGuard(plannerDataSource, structuredLogger, PlannerRuntimePrivilegeGuard.Boundary.RUNTIME);
  }

  @Bean
  public PlannerPersistenceProbe plannerPersistenceProbe(
      @Qualifier("plannerDataSource") ContextBoundDataSource plannerDataSource, StructuredLogger structuredLogger, OpenTelemetry openTelemetry) {
    return new PlannerPersistenceProbe(plannerDataSource, structuredLogger, openTelemetry);
  }

  @Bean
  public PlannerReadinessCheck plannerReadinessCheck(PlannerPersistenceProbe plannerPersistenceProbe) {
    return new PlannerReadinessCheck(plannerPersistenceProbe);
  }
}
