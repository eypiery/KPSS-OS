package dev.kpssos.platform.app.questionbank;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.examcatalog.ExamCatalogRepository;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityQueryService;
import dev.kpssos.platform.questionbank.application.ConceptUsabilityPort;
import dev.kpssos.platform.questionbank.application.ExamVersionLookup;
import dev.kpssos.platform.questionbank.application.QuestionBankAuthoringService;
import dev.kpssos.platform.questionbank.delivery.LearnerQuestionDelivery;
import dev.kpssos.platform.questionbank.derivation.PostgresPublishedQuestionVersionReader;
import dev.kpssos.platform.questionbank.derivation.PostgresQuestionVersionSecretReader;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import dev.kpssos.platform.questionbank.derivation.QuestionVersionSecretReader;
import io.opentelemetry.api.OpenTelemetry;
import java.time.Clock;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Composition-root wiring of the Question Bank's application services (W5-W; WAVE5_EXECUTION_BRIEF §7 W3-9 and W4-9).
 * Gated on the SAME off-by-default switch as {@code QuestionBankModule} ({@code
 * kpss.platform.questionbank.datasource.jdbc-url}): a deployment without the Question Bank carries none of these beans.
 *
 * <p>It lives in {@code platform-app}, not in the module, because it bridges contexts: {@code platform-question-bank}
 * may not depend on {@code platform-exam-catalog} or {@code platform-knowledge-engine} (§M28), so the two cross-context
 * ports are implemented HERE, over the sibling modules' in-process services, speaking only the generated contracts:
 *
 * <ul>
 *   <li>{@link ExamVersionLookup}: {@link InProcessExamVersionLookup} over the Exam Catalog repository when that context
 *       is wired, else {@link UnconfiguredExamCatalogLookup} (knows no version; fail closed);
 *   <li>{@link ConceptUsabilityPort}: {@link KnowledgeEngineConceptUsabilityPort} over the Knowledge Engine query
 *       service when that context is wired, else {@link UnconfiguredKnowledgeEngineConceptUsabilityPort} (always not
 *       ready; fail closed). The W5-L stub is never wired.
 * </ul>
 *
 * <p>Derived artifacts (W4-8 / W4-9): {@link QuestionArtifactDeriver} reads the learner-safe rows through {@link
 * PostgresPublishedQuestionVersionReader} on the RUNTIME pool and the answer key through {@link
 * PostgresQuestionVersionSecretReader} on the optional SECURE pool (T6). Without the secure pool the deriver gets {@link
 * UnconfiguredSecureAnswerKeyReader}: secure grading fails closed, learner delivery keeps working. Every runtime bean
 * binds the runtime pool and outbox by explicit {@code @Qualifier}, never by type.
 *
 * <p>The beans are in-process seams only: no HTTP route, no transport, nothing runs at startup, and no connection is
 * opened beyond the module's own pools.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(prefix = "kpss.platform.questionbank.datasource", name = "jdbc-url")
public class QuestionBankCompositionConfiguration {

  @Bean
  public ExamVersionLookup questionBankExamVersionLookup(ObjectProvider<ExamCatalogRepository> examCatalogRepository) {
    ExamCatalogRepository repository = examCatalogRepository.getIfAvailable();
    return repository != null ? new InProcessExamVersionLookup(repository) : new UnconfiguredExamCatalogLookup();
  }

  @Bean
  public ConceptUsabilityPort questionBankConceptUsabilityPort(
      ObjectProvider<ConceptUsabilityQueryService> conceptUsabilityQuery, StructuredLogger structuredLogger, OpenTelemetry openTelemetry) {
    ConceptUsabilityQueryService query = conceptUsabilityQuery.getIfAvailable();
    return query != null
        ? new KnowledgeEngineConceptUsabilityPort(query, structuredLogger, openTelemetry)
        : new UnconfiguredKnowledgeEngineConceptUsabilityPort();
  }

  @Bean
  public QuestionBankAuthoringService questionBankAuthoringService(
      @Qualifier("questionBankDataSource") ContextBoundDataSource questionBankDataSource,
      @Qualifier("questionBankOutboxStore") OutboxStore questionBankOutboxStore,
      @Qualifier("questionBankExamVersionLookup") ExamVersionLookup questionBankExamVersionLookup,
      @Qualifier("questionBankConceptUsabilityPort") ConceptUsabilityPort questionBankConceptUsabilityPort,
      ObjectMapper objectMapper) {
    return new QuestionBankAuthoringService(
        questionBankDataSource.dataSource(),
        questionBankOutboxStore,
        questionBankExamVersionLookup,
        questionBankConceptUsabilityPort,
        objectMapper,
        Clock.systemUTC(),
        UUID::randomUUID);
  }

  @Bean
  public PostgresPublishedQuestionVersionReader questionBankPublishedQuestionVersionReader(
      @Qualifier("questionBankDataSource") ContextBoundDataSource questionBankDataSource, ObjectMapper objectMapper) {
    return new PostgresPublishedQuestionVersionReader(questionBankDataSource, objectMapper);
  }

  /** The answer-key reader: the secure pool when it is configured (T6), else the fail-closed placeholder. */
  @Bean
  public QuestionVersionSecretReader questionBankAnswerKeyReader(
      @Qualifier("questionBankSecureDataSource") ObjectProvider<ContextBoundDataSource> questionBankSecureDataSource,
      ObjectMapper objectMapper) {
    ContextBoundDataSource secure = questionBankSecureDataSource.getIfAvailable();
    return secure != null ? new PostgresQuestionVersionSecretReader(secure, objectMapper) : new UnconfiguredSecureAnswerKeyReader();
  }

  @Bean
  public QuestionArtifactDeriver questionBankArtifactDeriver(
      @Qualifier("questionBankPublishedQuestionVersionReader") PostgresPublishedQuestionVersionReader questionBankPublishedQuestionVersionReader,
      @Qualifier("questionBankAnswerKeyReader") QuestionVersionSecretReader questionBankAnswerKeyReader) {
    return new QuestionArtifactDeriver(questionBankPublishedQuestionVersionReader, questionBankAnswerKeyReader);
  }

  /** Learner delivery reads DERIVED artifacts only, through its own port (lead decision W2-6). */
  @Bean
  public LearnerQuestionDelivery questionBankLearnerQuestionDelivery(@Qualifier("questionBankArtifactDeriver") QuestionArtifactDeriver questionBankArtifactDeriver) {
    return new LearnerQuestionDelivery(questionBankArtifactDeriver);
  }
}
