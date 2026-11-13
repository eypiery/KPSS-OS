package dev.kpssos.platform.knowledgeengine;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.outbox.EventBackbone;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityQueryService;
import dev.kpssos.platform.knowledgeengine.query.PostgresConceptUsabilityReadModel;
import io.opentelemetry.api.OpenTelemetry;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;

/**
 * The Knowledge Engine authoring bounded context (MIGRATION_ROADMAP §M15, Wave 5 W5-A).
 *
 * <p>{@code @Import}-ed by {@code PlatformApplication}, a sibling module in the SAME modular
 * monolith — not a separate deployable. Wired only when {@code
 * kpss.platform.knowledgeengine.datasource.jdbc-url} is present; a deployment without it is
 * unaffected — no bean, no readiness check. Disabled by default.
 *
 * <p>Its datastore is a {@link ContextBoundDataSource} (context {@code "knowledge-engine"}): it
 * authenticates as the context's OWN non-privileged role ({@code kpss_knowledge_engine_app}) and
 * pins {@code search_path} to its OWN {@code knowledge_engine} schema. It NEVER injects the
 * foundation {@code RuntimeDatabase} or a sibling context's datasource, and holds NO grant on a
 * sibling schema.
 *
 * <p>W5-A scope: schema/datastore ownership, the startup privilege guard, readiness, a thin
 * repository seam and outbox wiring. NON-AUTHORITATIVE: Core stays the authoring authority; there is
 * no shadow consumer, no HTTP route and no provider connection here.
 *
 * <p>W5-W (WAVE5_EXECUTION_BRIEF §7 W3-9) adds the in-process concept usability query (W5-J): {@link
 * PostgresConceptUsabilityReadModel} on the runtime pool (read-only, no connection until queried) and
 * {@link ConceptUsabilityQueryService}. The operator authoring backfill (W5-F) is wired by the
 * composition root ({@code dev.kpssos.platform.app.knowledgeengine}) behind its own explicit switch
 * {@code kpss.platform.knowledgeengine.backfill.enabled} — never on a normal boot. W5-W2 adds the
 * import-only identity's exact-boundary gate ({@link KnowledgeEngineBackfillPrivilegeGuard}), wired with
 * the backfill and enforced by its runner before the first import; the W5-H shadow consumer stays
 * unwired in Wave 5 (brief §7 W6-2 / W6-4).
 *
 * <p>Every bean binds the runtime pool by an explicit {@code @Qualifier}, never by type, so the
 * optional import-only backfill pool can never be picked up by a runtime bean.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "kpss.platform.knowledgeengine.datasource", name = "jdbc-url")
@EnableConfigurationProperties(KnowledgeEngineProperties.class)
public class KnowledgeEngineModule {

  /** The {@link ContextBoundDataSource} context name of the runtime pool. */
  public static final String CONTEXT_NAME = "knowledge-engine";

  @Bean(destroyMethod = "close")
  public ContextBoundDataSource knowledgeEngineDataSource(KnowledgeEngineProperties properties) {
    KnowledgeEngineProperties.Datasource ds = properties.datasource();
    String schema = KnowledgeEngineSchema.requireCanonical(ds.schema());
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            CONTEXT_NAME,
            ds.jdbcUrl(),
            schema,
            ds.username(),
            ds.password(),
            ds.maxPoolSize(),
            ds.connectTimeoutSeconds(),
            ds.socketTimeoutSeconds()));
  }

  @Bean
  public KnowledgeEngineRuntimePrivilegeGuard knowledgeEngineRuntimePrivilegeGuard(
      @Qualifier("knowledgeEngineDataSource") ContextBoundDataSource knowledgeEngineDataSource, StructuredLogger structuredLogger) {
    return new KnowledgeEngineRuntimePrivilegeGuard(knowledgeEngineDataSource, structuredLogger);
  }

  /** This context's OWN outbox store (§M28 "a future bounded context owns its OWN outbox"). */
  @Bean
  public OutboxStore knowledgeEngineOutboxStore(
      @Qualifier("knowledgeEngineDataSource") ContextBoundDataSource knowledgeEngineDataSource, ObjectMapper objectMapper) {
    return new OutboxStore(knowledgeEngineDataSource.jdbc(), objectMapper);
  }

  @Bean
  public KnowledgeEngineRepository knowledgeEngineRepository(
      @Qualifier("knowledgeEngineDataSource") ContextBoundDataSource knowledgeEngineDataSource,
      @Qualifier("knowledgeEngineOutboxStore") OutboxStore knowledgeEngineOutboxStore) {
    return new PostgresKnowledgeEngineRepository(knowledgeEngineDataSource.dataSource(), knowledgeEngineOutboxStore);
  }

  @Bean
  public KnowledgeEnginePersistenceProbe knowledgeEnginePersistenceProbe(
      @Qualifier("knowledgeEngineDataSource") ContextBoundDataSource knowledgeEngineDataSource,
      StructuredLogger structuredLogger,
      OpenTelemetry openTelemetry) {
    return new KnowledgeEnginePersistenceProbe(knowledgeEngineDataSource, structuredLogger, openTelemetry);
  }

  @Bean
  public KnowledgeEngineReadinessCheck knowledgeEngineReadinessCheck(KnowledgeEnginePersistenceProbe knowledgeEnginePersistenceProbe) {
    return new KnowledgeEngineReadinessCheck(knowledgeEnginePersistenceProbe);
  }

  /**
   * W5-J read seam (W5-W wiring): the context's OWN runtime pool, SELECT only on {@code
   * backfill_checkpoint} / {@code concept} / {@code concept_redirect} / the W5-H apply cursor.
   * Concept-usability readiness follows the W5-H shadow consumer's own apply cursor ({@code
   * knowledge_engine_apply_cursor}, consumer {@code knowledge-engine-shadow}, stream {@code global}):
   * ready at its applied sequence while the stream is active and based on the latest completed
   * backfill run; at the latest completed watermark while the stream is not yet opened; NOT READY
   * while a backfill run is in progress, the stream is halted, or a newer completed run has not yet
   * been rebased onto (W3-8).
   */
  @Bean
  public PostgresConceptUsabilityReadModel knowledgeEngineConceptUsabilityReadModel(
      @Qualifier("knowledgeEngineDataSource") ContextBoundDataSource knowledgeEngineDataSource) {
    return new PostgresConceptUsabilityReadModel(knowledgeEngineDataSource.dataSource());
  }

  /**
   * The in-process port behind {@code knowledgeEngine.getConceptUsability} v1 (transport NOT bound in
   * Wave 5). Consumers outside the context reach it only through the composition root.
   */
  @Bean
  public ConceptUsabilityQueryService knowledgeEngineConceptUsabilityQueryService(
      PostgresConceptUsabilityReadModel knowledgeEngineConceptUsabilityReadModel) {
    return new ConceptUsabilityQueryService(knowledgeEngineConceptUsabilityReadModel);
  }

  /** Reuses the EXISTING {@link OutboxRelay} class — no second event backbone is built (§M28). */
  @Bean
  @ConditionalOnBean(EventBackbone.class)
  public OutboxRelay knowledgeEngineOutboxRelay(
      @Qualifier("knowledgeEngineOutboxStore") OutboxStore knowledgeEngineOutboxStore,
      EventBackbone eventBackbone,
      @Qualifier("knowledgeEngineDataSource") ContextBoundDataSource knowledgeEngineDataSource,
      FoundationProperties properties) {
    return new OutboxRelay(
        knowledgeEngineOutboxStore,
        eventBackbone,
        new DataSourceTransactionManager(knowledgeEngineDataSource.dataSource()),
        properties.outbox());
  }
}
