package dev.kpssos.platform.app.assessment.snapshot;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.assessment.pinning.JdbcPinningLedger;
import dev.kpssos.platform.assessment.pinning.PinningBackboneReader;
import dev.kpssos.platform.assessment.pinning.QuestionPinningConsumer;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import java.time.Clock;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Conditional;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

/**
 * Composition of Assessment question pinning (WAVE9_EXECUTION_BRIEF §2.1 T5 = D-W9-2, §4 W9-S), behind {@code
 * kpss.platform.assessment.pinning.enabled} (default false; {@link AssessmentPinningEnabledCondition}). With the switch
 * off, no bean of this class exists and no pool or thread is created.
 *
 * <p>With the switch ON, startup is REFUSED unless every prerequisite is present — never a silent partial wiring:
 *
 * <ul>
 *   <li>the Assessment runtime pool ({@code assessmentDataSource}, W9-A; needs {@code
 *       kpss.platform.assessment.datasource.jdbc-url});
 *   <li>the Question Bank deriver ({@code questionBankArtifactDeriver}; needs the Question Bank context). Without the
 *       secure answer-key pool the consumer still starts, but its first event raises {@code SECURE_READER_UNAVAILABLE}
 *       and halts (nothing is pinned);
 *   <li>the dedicated read-only backbone reader pool {@code
 *       kpss.platform.assessment.pinning.backbone-reader-datasource.*} ({@link BackboneReaderSettings}: never the runtime
 *       pool, the backbone writer pool or an Assessment pool; {@link BackboneReaderPool} guards the role both ways).
 * </ul>
 *
 * <p>The reader pool is NOT a default autowire candidate, so nothing else in the application can pick it up by type.
 */
@Configuration(proxyBeanMethods = false)
@Conditional(AssessmentPinningEnabledCondition.class)
public class AssessmentPinningConfiguration {

  /** Bean name and qualifier of the pinning backbone reader pool. */
  public static final String READER_POOL = "assessmentPinningBackboneReaderDataSource";

  /** Bean name of the Assessment runtime pool (W9-A, {@code AssessmentModule}). */
  public static final String ASSESSMENT_RUNTIME_POOL = "assessmentDataSource";

  @Bean(name = READER_POOL, destroyMethod = "close", defaultCandidate = false)
  public HikariDataSource assessmentPinningBackboneReaderDataSource(Environment environment, FoundationProperties foundation) {
    BackboneReaderSettings settings = BackboneReaderSettings.require(environment);
    return BackboneReaderPool.open(
        settings, foundation.outbox().backboneConnectTimeoutSeconds(), foundation.outbox().backboneSocketTimeoutSeconds());
  }

  @Bean
  public PinningBackboneReader assessmentPinningBackboneReader(@Qualifier(READER_POOL) HikariDataSource readerPool) {
    return new PinningBackboneReader(readerPool);
  }

  @Bean
  public QuestionArtifactSupplier assessmentQuestionArtifactSupplier(
      @Qualifier("questionBankArtifactDeriver") ObjectProvider<QuestionArtifactDeriver> questionBankArtifactDeriver,
      @Qualifier("questionBankSecureDataSource") ObjectProvider<ContextBoundDataSource> questionBankSecureDataSource,
      ObjectMapper objectMapper) {
    QuestionArtifactDeriver deriver = questionBankArtifactDeriver.getIfAvailable();
    if (deriver == null) {
      throw new IllegalStateException(
          "kpss.platform.assessment.pinning.enabled=true but the Question Bank context is not wired"
              + " (kpss.platform.questionbank.datasource.jdbc-url): the pinning consumer refuses to start");
    }
    return new QuestionArtifactSupplier(deriver, questionBankSecureDataSource.getIfAvailable() != null, objectMapper);
  }

  @Bean
  public JdbcPinningLedger assessmentPinningLedger(@Qualifier(ASSESSMENT_RUNTIME_POOL) ObjectProvider<ContextBoundDataSource> assessmentDataSource) {
    ContextBoundDataSource pool = assessmentDataSource.getIfAvailable();
    if (pool == null) {
      throw new IllegalStateException(
          "kpss.platform.assessment.pinning.enabled=true but the Assessment context is not wired"
              + " (kpss.platform.assessment.datasource.jdbc-url): the pinning consumer refuses to start");
    }
    return new JdbcPinningLedger(pool.dataSource(), Clock.systemUTC());
  }

  @Bean
  public QuestionPinningConsumer assessmentQuestionPinningConsumer(
      @Qualifier("assessmentPinningBackboneReader") PinningBackboneReader assessmentPinningBackboneReader,
      @Qualifier("assessmentPinningLedger") JdbcPinningLedger assessmentPinningLedger,
      @Qualifier("assessmentQuestionArtifactSupplier") QuestionArtifactSupplier assessmentQuestionArtifactSupplier,
      ObjectMapper objectMapper) {
    return new QuestionPinningConsumer(
        assessmentPinningBackboneReader, assessmentPinningLedger, assessmentQuestionArtifactSupplier, objectMapper, Clock.systemUTC());
  }

  @Bean
  public AssessmentPinningLifecycle assessmentPinningLifecycle(
      @Qualifier("assessmentQuestionPinningConsumer") QuestionPinningConsumer assessmentQuestionPinningConsumer,
      StructuredLogger structuredLogger) {
    return new AssessmentPinningLifecycle(assessmentQuestionPinningConsumer, structuredLogger);
  }
}
