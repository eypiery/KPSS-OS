package dev.kpssos.platform.questionbank;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.outbox.EventBackbone;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import io.opentelemetry.api.OpenTelemetry;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;

/**
 * The Question Bank authoring bounded context (MIGRATION_ROADMAP §M15.3 / FTA16, Wave 5 W5-K).
 *
 * <p>{@code @Import}-ed by {@code PlatformApplication}, a sibling module in the SAME modular monolith
 * — not a separate deployable. Wired only when {@code kpss.platform.questionbank.datasource.jdbc-url}
 * is present; a deployment without it is unaffected — no bean, no readiness check. Disabled by
 * default.
 *
 * <p>Its runtime datastore is a {@link ContextBoundDataSource} (context {@value #CONTEXT_NAME}): it
 * authenticates as the context's OWN non-privileged role ({@code kpss_question_bank_app}) and pins
 * {@code search_path} to its OWN {@code question_bank} schema. It NEVER injects the foundation {@code
 * RuntimeDatabase} or a sibling context's datasource, and holds NO grant on a sibling schema.
 *
 * <p>Decision T6: the answer-key table is unreadable by that runtime role. The ONLY reader is the
 * optional secure DataSource ({@value #SECURE_CONTEXT_NAME}, role {@code kpss_question_bank_secure}),
 * wired only when {@code kpss.platform.questionbank.secure-datasource.jdbc-url} is ALSO present —
 * never by default (its transport is a later wave) — and guarded by its own exact-boundary check.
 *
 * <p>Every runtime bean (guard, outbox store, repository, probe, relay) binds the runtime pool by an
 * explicit {@code @Qualifier}, never by type or parameter name, so enabling the secure reader can never
 * re-route a runtime bean onto the answer-key identity.
 *
 * <p>W5-K scope: schema/datastore ownership, the startup privilege guards, readiness, a thin
 * repository seam and outbox wiring. No HTTP route and no provider connection exist here.
 *
 * <p>W5-W (WAVE5_EXECUTION_BRIEF §7 W3-9 / W4-9): the application services (authoring, the artifact
 * deriver, learner delivery) are wired by the composition root ({@code
 * dev.kpssos.platform.app.questionbank.QuestionBankCompositionConfiguration}) behind this same switch,
 * because their concept-usability and exam-version ports are implemented over sibling contexts this
 * module may not depend on (§M28). They bind the pools declared here by the same explicit qualifiers.
 *
 * <p>W5-W2 (§7 W5-8 (a)): the W5-N {@code baseline.BaselineQuestionImporter} is registered by the
 * composition root ({@code dev.kpssos.platform.app.questionbank.QuestionBankBaselineImportConfiguration})
 * behind its own explicit operator switch {@code kpss.platform.questionbank.baseline-import.enabled}
 * (default false) — never on a normal boot, and never merely because this context is wired.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "kpss.platform.questionbank.datasource", name = "jdbc-url")
@EnableConfigurationProperties(QuestionBankProperties.class)
public class QuestionBankModule {

  /** The {@link ContextBoundDataSource} context name of the runtime pool. */
  public static final String CONTEXT_NAME = "question-bank";

  /** The {@link ContextBoundDataSource} context name of the optional secure reader pool. */
  public static final String SECURE_CONTEXT_NAME = "question-bank-secure";

  private static ContextBoundDataSource create(String contextName, QuestionBankProperties.Datasource ds) {
    String schema = QuestionBankSchema.requireCanonical(ds.schema());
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
  public ContextBoundDataSource questionBankDataSource(QuestionBankProperties properties) {
    return create(CONTEXT_NAME, properties.datasource());
  }

  @Bean
  public QuestionBankRuntimePrivilegeGuard questionBankRuntimePrivilegeGuard(
      @Qualifier("questionBankDataSource") ContextBoundDataSource questionBankDataSource, StructuredLogger structuredLogger) {
    return new QuestionBankRuntimePrivilegeGuard(questionBankDataSource, structuredLogger, QuestionBankRuntimePrivilegeGuard.Boundary.RUNTIME);
  }

  /** The optional answer-key reader (T6) — absent unless its own JDBC URL is configured. */
  @Bean(destroyMethod = "close")
  @ConditionalOnProperty(prefix = "kpss.platform.questionbank.secure-datasource", name = "jdbc-url")
  public ContextBoundDataSource questionBankSecureDataSource(QuestionBankProperties properties) {
    return create(SECURE_CONTEXT_NAME, properties.secureDatasource());
  }

  @Bean
  @ConditionalOnProperty(prefix = "kpss.platform.questionbank.secure-datasource", name = "jdbc-url")
  public QuestionBankRuntimePrivilegeGuard questionBankSecureReaderPrivilegeGuard(
      @Qualifier("questionBankSecureDataSource") ContextBoundDataSource questionBankSecureDataSource, StructuredLogger structuredLogger) {
    return new QuestionBankRuntimePrivilegeGuard(
        questionBankSecureDataSource, structuredLogger, QuestionBankRuntimePrivilegeGuard.Boundary.SECURE_READER);
  }

  /** This context's OWN outbox store (§M28 "a future bounded context owns its OWN outbox"). */
  @Bean
  public OutboxStore questionBankOutboxStore(@Qualifier("questionBankDataSource") ContextBoundDataSource questionBankDataSource, ObjectMapper objectMapper) {
    return new OutboxStore(questionBankDataSource.jdbc(), objectMapper);
  }

  @Bean
  public QuestionBankRepository questionBankRepository(@Qualifier("questionBankDataSource") ContextBoundDataSource questionBankDataSource) {
    return new PostgresQuestionBankRepository(questionBankDataSource.dataSource());
  }

  @Bean
  public QuestionBankPersistenceProbe questionBankPersistenceProbe(
      @Qualifier("questionBankDataSource") ContextBoundDataSource questionBankDataSource, StructuredLogger structuredLogger, OpenTelemetry openTelemetry) {
    return new QuestionBankPersistenceProbe(questionBankDataSource, structuredLogger, openTelemetry);
  }

  @Bean
  public QuestionBankReadinessCheck questionBankReadinessCheck(QuestionBankPersistenceProbe questionBankPersistenceProbe) {
    return new QuestionBankReadinessCheck(questionBankPersistenceProbe);
  }

  /** Reuses the EXISTING {@link OutboxRelay} class — no second event backbone is built (§M28). */
  @Bean
  @ConditionalOnBean(EventBackbone.class)
  public OutboxRelay questionBankOutboxRelay(
      @Qualifier("questionBankOutboxStore") OutboxStore questionBankOutboxStore,
      EventBackbone eventBackbone,
      @Qualifier("questionBankDataSource") ContextBoundDataSource questionBankDataSource,
      FoundationProperties properties) {
    return new OutboxRelay(
        questionBankOutboxStore,
        eventBackbone,
        new DataSourceTransactionManager(questionBankDataSource.dataSource()),
        properties.outbox());
  }
}
