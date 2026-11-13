package dev.kpssos.platform.curriculum;

import com.fasterxml.jackson.databind.ObjectMapper;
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
 * The Curriculum Registry bounded context (MIGRATION_ROADMAP §M13.2 / §M13.5, Wave 3 W3-B).
 *
 * <p>{@code @Import}-ed by {@code PlatformApplication}, a sibling module in the SAME modular
 * monolith — not a separate deployable. Wired only when {@code
 * kpss.platform.curriculum.datasource.jdbc-url} is present; a foundation-only deployment (or one
 * with only Account Lifecycle configured) is unaffected — no bean, no readiness check.
 *
 * <p>Its datastore is a {@link ContextBoundDataSource}: it authenticates as the context's OWN
 * non-privileged role and pins {@code search_path} to its OWN {@code curriculum_registry}
 * schema — a binding {@link CurriculumRegistrySchema} makes impossible to redirect by
 * configuration. It NEVER injects the foundation {@code RuntimeDatabase} or a sibling context's
 * datasource, and holds NO grant on a sibling schema.
 *
 * <p>W3-B scope: schema/datastore ownership, CurriculumVersion/Subject/Topic persistence,
 * deterministic local import from the current legacy curriculum content, node-for-node
 * reconciliation, and {@code CurriculumVersionPublished} event publication through the existing
 * transactional-outbox convention. NON-AUTHORITATIVE: no production cutover, no Core
 * subjects/topics read-only transition, no Exam Catalog / Preparation persistence (those are
 * later slices).
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "kpss.platform.curriculum.datasource", name = "jdbc-url")
@EnableConfigurationProperties(CurriculumRegistryProperties.class)
public class CurriculumRegistryModule {

  @Bean(destroyMethod = "close")
  public ContextBoundDataSource curriculumRegistryDataSource(CurriculumRegistryProperties properties) {
    CurriculumRegistryProperties.Datasource ds = properties.datasource();
    String schema = CurriculumRegistrySchema.requireCanonical(ds.schema());
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "curriculum-registry",
            ds.jdbcUrl(),
            schema,
            ds.username(),
            ds.password(),
            ds.maxPoolSize(),
            ds.connectTimeoutSeconds(),
            ds.socketTimeoutSeconds()));
  }

  @Bean
  public CurriculumRegistryRuntimePrivilegeGuard curriculumRegistryRuntimePrivilegeGuard(
      ContextBoundDataSource curriculumRegistryDataSource, StructuredLogger structuredLogger) {
    return new CurriculumRegistryRuntimePrivilegeGuard(curriculumRegistryDataSource, structuredLogger);
  }

  /** This context's OWN outbox store (§M28 "a future bounded context owns its OWN outbox"). */
  @Bean
  public OutboxStore curriculumOutboxStore(
      ContextBoundDataSource curriculumRegistryDataSource, ObjectMapper objectMapper) {
    return new OutboxStore(curriculumRegistryDataSource.jdbc(), objectMapper);
  }

  @Bean
  public CurriculumRegistryRepository curriculumRegistryRepository(
      ContextBoundDataSource curriculumRegistryDataSource, OutboxStore curriculumOutboxStore) {
    return new PostgresCurriculumRegistryRepository(curriculumRegistryDataSource.dataSource(), curriculumOutboxStore);
  }

  @Bean
  public LegacyCurriculumSource legacyCurriculumSource(ObjectMapper objectMapper) {
    return new CanonicalJsonCurriculumSource(objectMapper);
  }

  @Bean
  public CurriculumPublicationService curriculumPublicationService(
      CurriculumRegistryRepository curriculumRegistryRepository, LegacyCurriculumSource legacyCurriculumSource) {
    return new CurriculumPublicationService(curriculumRegistryRepository, legacyCurriculumSource);
  }

  /** Topic -> Concept mapping persistence (W3-E) — this context's own schema only, append-only, no Concept table. */
  @Bean
  public TopicConceptMappingRepository topicConceptMappingRepository(ContextBoundDataSource curriculumRegistryDataSource) {
    return new PostgresTopicConceptMappingRepository(curriculumRegistryDataSource.dataSource());
  }

  /**
   * The mapping governance workflow + the explicit-version lookup seam. There is deliberately NO {@link
   * ConceptCatalogView} bean here: the only adapter, {@code conceptcatalog.SpringKeShadowConceptCatalog}
   * (W5-J, local evidence only), is not wired as a bean, so a caller of {@code seal} must supply the view. Nothing consumes the lookup yet.
   */
  @Bean
  public TopicConceptMappingService topicConceptMappingService(
      TopicConceptMappingRepository topicConceptMappingRepository, CurriculumRegistryRepository curriculumRegistryRepository) {
    return new TopicConceptMappingService(topicConceptMappingRepository, curriculumRegistryRepository, java.time.Clock.systemUTC());
  }

  @Bean
  public CurriculumRegistryPersistenceProbe curriculumRegistryPersistenceProbe(
      ContextBoundDataSource curriculumRegistryDataSource, StructuredLogger structuredLogger, OpenTelemetry openTelemetry) {
    return new CurriculumRegistryPersistenceProbe(curriculumRegistryDataSource, structuredLogger, openTelemetry);
  }

  @Bean
  public CurriculumRegistryReadinessCheck curriculumRegistryReadinessCheck(CurriculumRegistryPersistenceProbe probe) {
    return new CurriculumRegistryReadinessCheck(probe);
  }

  /**
   * Reuses the EXISTING {@link OutboxRelay} class against THIS context's own outbox store — no
   * second event backbone is built (§M28). Wired only when the shared backbone is configured
   * ({@code kpss.platform.backbone.jdbc-url}); a deployment without a backbone still gets a
   * fully-functional Curriculum Registry (the outbox row is durably written either way — only
   * relaying it onward needs the backbone).
   */
  @Bean
  @ConditionalOnBean(EventBackbone.class)
  public OutboxRelay curriculumOutboxRelay(
      OutboxStore curriculumOutboxStore,
      EventBackbone eventBackbone,
      ContextBoundDataSource curriculumRegistryDataSource,
      FoundationProperties properties) {
    return new OutboxRelay(
        curriculumOutboxStore,
        eventBackbone,
        new DataSourceTransactionManager(curriculumRegistryDataSource.dataSource()),
        properties.outbox());
  }
}
