package dev.kpssos.platform.assessment;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import io.opentelemetry.api.OpenTelemetry;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * The Assessment bounded context (MIGRATION_ROADMAP §M22 / §M23, Wave 9 W9-A; WAVE9_EXECUTION_BRIEF §2 T1 / T3 / T4).
 *
 * <p>{@code @Import}-ed by {@code PlatformApplication}, a sibling module in the SAME modular monolith — not a separate
 * deployable. Wired only when {@code kpss.platform.assessment.datasource.jdbc-url} is present; a deployment without it
 * is unaffected — no bean, no readiness check, no connection. Disabled by default.
 *
 * <p>Up to three {@link ContextBoundDataSource}s, each pinned to the {@code assessment} schema and authenticated as its
 * OWN non-privileged role, each verified at startup by an {@link AssessmentRuntimePrivilegeGuard} that fails closed in
 * both directions (T3):
 *
 * <ul>
 *   <li>{@code assessmentDataSource} (context {@value #CONTEXT_NAME}, {@code kpss_assessment_app}) — always, when the
 *       context is wired;
 *   <li>{@code assessmentGradingDataSource} (context {@value #GRADER_CONTEXT_NAME}, {@code kpss_assessment_grader}) —
 *       only when {@code grading-datasource.jdbc-url} is also set;
 *   <li>{@code assessmentBackfillDataSource} (context {@value #BACKFILL_CONTEXT_NAME}, {@code kpss_assessment_backfill})
 *       — only when {@code backfill-datasource.jdbc-url} is also set.
 * </ul>
 *
 * <p>The module also registers this context's OWN outbox store ({@code assessmentOutboxStore}) over the runtime pool.
 * No outbox relay is registered: the {@code assessment.attempt.completed} relay is off in Wave 9 (D-W9-3). This module
 * registers no store, pinning consumer, attempt service, backfill or route: the composition root ({@code
 * dev.kpssos.platform.app.assessment..}) builds them, binding the pools declared here by their explicit qualifiers. It
 * NEVER injects the foundation {@code RuntimeDatabase} or a sibling context's datasource. NON-AUTHORITATIVE: exams-api
 * stays the legacy writer.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "kpss.platform.assessment.datasource", name = "jdbc-url")
@EnableConfigurationProperties(AssessmentProperties.class)
public class AssessmentModule {

  /** The {@link ContextBoundDataSource} context name of the runtime pool. */
  public static final String CONTEXT_NAME = "assessment";

  /** The {@link ContextBoundDataSource} context name of the optional grader pool. */
  public static final String GRADER_CONTEXT_NAME = "assessment-grader";

  /** The {@link ContextBoundDataSource} context name of the optional backfill pool. */
  public static final String BACKFILL_CONTEXT_NAME = "assessment-backfill";

  /** Builds a schema-pinned pool for one Assessment datastore boundary. */
  public static ContextBoundDataSource create(String contextName, AssessmentProperties.Datasource ds) {
    String schema = AssessmentSchema.requireCanonical(ds.schema());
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
  public ContextBoundDataSource assessmentDataSource(AssessmentProperties properties) {
    return create(CONTEXT_NAME, properties.datasource());
  }

  @Bean
  public AssessmentRuntimePrivilegeGuard assessmentRuntimePrivilegeGuard(
      @Qualifier("assessmentDataSource") ContextBoundDataSource assessmentDataSource, StructuredLogger structuredLogger) {
    return new AssessmentRuntimePrivilegeGuard(assessmentDataSource, structuredLogger, AssessmentRuntimePrivilegeGuard.Boundary.RUNTIME);
  }

  /** The submit-time key reader (T3 / T6) — absent unless its own JDBC URL is configured. */
  @Bean(destroyMethod = "close")
  @ConditionalOnProperty(prefix = "kpss.platform.assessment.grading-datasource", name = "jdbc-url")
  public ContextBoundDataSource assessmentGradingDataSource(AssessmentProperties properties) {
    return create(GRADER_CONTEXT_NAME, properties.gradingDatasource());
  }

  @Bean
  @ConditionalOnProperty(prefix = "kpss.platform.assessment.grading-datasource", name = "jdbc-url")
  public AssessmentRuntimePrivilegeGuard assessmentGraderPrivilegeGuard(
      @Qualifier("assessmentGradingDataSource") ContextBoundDataSource assessmentGradingDataSource, StructuredLogger structuredLogger) {
    return new AssessmentRuntimePrivilegeGuard(assessmentGradingDataSource, structuredLogger, AssessmentRuntimePrivilegeGuard.Boundary.GRADER);
  }

  /** The historical set-replace pool (T3 / T8) — absent unless its own JDBC URL is configured. */
  @Bean(destroyMethod = "close")
  @ConditionalOnProperty(prefix = "kpss.platform.assessment.backfill-datasource", name = "jdbc-url")
  public ContextBoundDataSource assessmentBackfillDataSource(AssessmentProperties properties) {
    return create(BACKFILL_CONTEXT_NAME, properties.backfillDatasource());
  }

  @Bean
  @ConditionalOnProperty(prefix = "kpss.platform.assessment.backfill-datasource", name = "jdbc-url")
  public AssessmentRuntimePrivilegeGuard assessmentBackfillPrivilegeGuard(
      @Qualifier("assessmentBackfillDataSource") ContextBoundDataSource assessmentBackfillDataSource, StructuredLogger structuredLogger) {
    return new AssessmentRuntimePrivilegeGuard(
        assessmentBackfillDataSource, structuredLogger, AssessmentRuntimePrivilegeGuard.Boundary.BACKFILL);
  }

  /** This context's OWN outbox (§M28). No relay is wired: the completed-event relay is off in Wave 9. */
  @Bean
  public OutboxStore assessmentOutboxStore(
      @Qualifier("assessmentDataSource") ContextBoundDataSource assessmentDataSource, ObjectMapper objectMapper) {
    return new OutboxStore(assessmentDataSource.jdbc(), objectMapper);
  }

  @Bean
  public AssessmentPersistenceProbe assessmentPersistenceProbe(
      @Qualifier("assessmentDataSource") ContextBoundDataSource assessmentDataSource,
      StructuredLogger structuredLogger,
      OpenTelemetry openTelemetry) {
    return new AssessmentPersistenceProbe(assessmentDataSource, structuredLogger, openTelemetry);
  }

  @Bean
  public AssessmentReadinessCheck assessmentReadinessCheck(AssessmentPersistenceProbe assessmentPersistenceProbe) {
    return new AssessmentReadinessCheck(assessmentPersistenceProbe);
  }
}
