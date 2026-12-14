package dev.kpssos.platform.examcatalog;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.examcatalog.scoring.BundledScoringPolicySource;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyQuery;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyRegistration;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyRepository;
import dev.kpssos.platform.examcatalog.scoring.PostgresExamScoringPolicyRepository;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.outbox.EventBackbone;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import io.opentelemetry.api.OpenTelemetry;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;

/**
 * The Exam Catalog bounded context (MIGRATION_ROADMAP §M13.1/§M13.5, Wave 3 W3-C).
 *
 * <p>{@code @Import}-ed by {@code PlatformApplication}, a sibling module in the SAME modular
 * monolith — not a separate deployable. Wired only when {@code
 * kpss.platform.examcatalog.datasource.jdbc-url} is present; a deployment without it is
 * unaffected — no bean, no readiness check.
 *
 * <p>Its datastore is a {@link ContextBoundDataSource}: it authenticates as the context's OWN
 * non-privileged role and pins {@code search_path} to its OWN {@code exam_catalog} schema. It
 * NEVER injects the foundation {@code RuntimeDatabase} or a sibling context's datasource
 * (Curriculum Registry included — {@code curriculumSubjectId} is an ID-only value, never a
 * repository call), and holds NO grant on a sibling schema.
 *
 * <p>W3-C scope: schema/datastore ownership, ExamDefinition/ExamVersion/ExamVersionSection
 * persistence, deterministic local import of the current KPSS baseline, local reconciliation, and
 * {@code ExamVersionPublished} event publication through the existing transactional-outbox
 * convention. NON-AUTHORITATIVE: no production cutover, no Preparation, no Topic/Concept.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "kpss.platform.examcatalog.datasource", name = "jdbc-url")
@EnableConfigurationProperties(ExamCatalogProperties.class)
public class ExamCatalogModule {

  @Bean(destroyMethod = "close")
  public ContextBoundDataSource examCatalogDataSource(ExamCatalogProperties properties) {
    ExamCatalogProperties.Datasource ds = properties.datasource();
    String schema = ExamCatalogSchema.requireCanonical(ds.schema());
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "exam-catalog",
            ds.jdbcUrl(),
            schema,
            ds.username(),
            ds.password(),
            ds.maxPoolSize(),
            ds.connectTimeoutSeconds(),
            ds.socketTimeoutSeconds()));
  }

  @Bean
  public ExamCatalogRuntimePrivilegeGuard examCatalogRuntimePrivilegeGuard(
      ContextBoundDataSource examCatalogDataSource, StructuredLogger structuredLogger) {
    return new ExamCatalogRuntimePrivilegeGuard(examCatalogDataSource, structuredLogger);
  }

  /** This context's OWN outbox store (§M28 "a future bounded context owns its OWN outbox"). */
  @Bean
  public OutboxStore examCatalogOutboxStore(ContextBoundDataSource examCatalogDataSource, ObjectMapper objectMapper) {
    return new OutboxStore(examCatalogDataSource.jdbc(), objectMapper);
  }

  @Bean
  public ExamCatalogRepository examCatalogRepository(ContextBoundDataSource examCatalogDataSource, OutboxStore examCatalogOutboxStore) {
    return new PostgresExamCatalogRepository(examCatalogDataSource.dataSource(), examCatalogOutboxStore);
  }

  @Bean
  public KpssExamSource kpssExamSource(ObjectMapper objectMapper) {
    return new CanonicalKpssExamSource(objectMapper);
  }

  @Bean
  public ExamCatalogPublicationService examCatalogPublicationService(ExamCatalogRepository examCatalogRepository, KpssExamSource kpssExamSource) {
    return new ExamCatalogPublicationService(examCatalogRepository, kpssExamSource);
  }

  /** W9-K (D-W9-1): the insert-only scoring-policy store, over this context's own pool. */
  @Bean
  public ExamScoringPolicyRepository examScoringPolicyRepository(ContextBoundDataSource examCatalogDataSource) {
    return new PostgresExamScoringPolicyRepository(examCatalogDataSource.dataSource());
  }

  /** W9-K: the public, read-only scoring-policy query (T12 seam). */
  @Bean
  public ExamScoringPolicyQuery examScoringPolicyQuery(
      ExamScoringPolicyRepository examScoringPolicyRepository, ExamCatalogRepository examCatalogRepository) {
    return new ExamScoringPolicyQuery(examScoringPolicyRepository, examCatalogRepository);
  }

  /** W9-K: the idempotent registration capability; it runs only through the off-by-default operator runner. */
  @Bean
  public ExamScoringPolicyRegistration examScoringPolicyRegistration(
      ExamCatalogRepository examCatalogRepository, ExamScoringPolicyRepository examScoringPolicyRepository) {
    return new ExamScoringPolicyRegistration(examCatalogRepository, examScoringPolicyRepository);
  }

  /** W9-K: the checked-in KPSS v1 scoring policy file (a classpath read; nothing is read at bean creation). */
  @Bean
  public BundledScoringPolicySource kpssScoringPolicySource(ObjectMapper objectMapper) {
    return BundledScoringPolicySource.kpssV1(objectMapper);
  }

  @Bean
  public ExamCatalogPersistenceProbe examCatalogPersistenceProbe(
      ContextBoundDataSource examCatalogDataSource, StructuredLogger structuredLogger, OpenTelemetry openTelemetry) {
    return new ExamCatalogPersistenceProbe(examCatalogDataSource, structuredLogger, openTelemetry);
  }

  @Bean
  public ExamCatalogReadinessCheck examCatalogReadinessCheck(ExamCatalogPersistenceProbe probe) {
    return new ExamCatalogReadinessCheck(probe);
  }

  /** Reuses the EXISTING {@link OutboxRelay} class — no second event backbone is built (§M28). */
  @Bean
  @ConditionalOnBean(EventBackbone.class)
  public OutboxRelay examCatalogOutboxRelay(
      OutboxStore examCatalogOutboxStore,
      EventBackbone eventBackbone,
      ContextBoundDataSource examCatalogDataSource,
      FoundationProperties properties) {
    return new OutboxRelay(
        examCatalogOutboxStore, eventBackbone, new DataSourceTransactionManager(examCatalogDataSource.dataSource()), properties.outbox());
  }
}
