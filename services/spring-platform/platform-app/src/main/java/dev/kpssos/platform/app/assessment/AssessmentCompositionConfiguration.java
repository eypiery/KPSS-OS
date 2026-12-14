package dev.kpssos.platform.app.assessment;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.GetMigratedBaselinePreparationResponse;
import dev.kpssos.platform.assessment.application.AttemptPreparationPort;
import dev.kpssos.platform.assessment.application.AttemptService;
import dev.kpssos.platform.assessment.application.ScoringPolicyPort;
import dev.kpssos.platform.assessment.persistence.JdbcAttemptStore;
import dev.kpssos.platform.assessment.persistence.JdbcGradingKeySource;
import dev.kpssos.platform.assessment.persistence.JdbcPinnedQuestionCatalog;
import dev.kpssos.platform.assessment.persistence.JdbcTransactions;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicy;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyQuery;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.preparation.BaselineTarget;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery;
import java.time.Clock;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Condition;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.context.annotation.Conditional;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.type.AnnotatedTypeMetadata;

/**
 * Composition root of the Assessment attempt engine (WAVE9_EXECUTION_BRIEF §4 W9-E; T12 seams only).
 *
 * <p>Wired only when every datastore it needs is configured — the Assessment runtime pool ({@code
 * kpss.platform.assessment.datasource.jdbc-url}), the Assessment grader pool ({@code
 * kpss.platform.assessment.grading-datasource.jdbc-url}), Preparation and Exam Catalog. A default deployment configures
 * none of them, so no bean exists (off by default). This class builds no route: the transport is W9-P's, gated by {@code
 * kpss.platform.assessment.attempt-routes.enabled}.
 *
 * <ul>
 *   <li>{@link AttemptService} over the JDBC stores of {@code assessment.persistence}: attempts, answers, results and the
 *       outbox through {@code assessmentDataSource} ({@code kpss_assessment_app}); keys only through {@code
 *       assessmentGradingDataSource} ({@code kpss_assessment_grader});
 *   <li>{@link BaselinePreparationAdapter}: D-W9-7 over {@code preparation.MigratedBaselinePreparationQuery} and the
 *       {@code preparation.BaselineTarget} bean ({@code KPSS_V1});
 *   <li>{@link ScoringPolicyAdapter}: D-W9-1 over W9-K's {@code examcatalog.scoring.ExamScoringPolicyQuery}.
 * </ul>
 *
 * Nothing here reaches {@code questionbank..}, {@code knowledgeengine..}, {@code learning..} or {@code planner..}.
 */
@Configuration(proxyBeanMethods = false)
@Conditional(AssessmentCompositionConfiguration.AttemptEngineWired.class)
public class AssessmentCompositionConfiguration {

  /** Bean name of the Assessment runtime pool (W9-A, {@code AssessmentModule}). */
  public static final String RUNTIME_POOL = "assessmentDataSource";

  /** Bean name of the Assessment grader pool (W9-A, {@code AssessmentModule}). */
  public static final String GRADER_POOL = "assessmentGradingDataSource";

  @Bean
  public BaselinePreparationAdapter assessmentBaselinePreparationAdapter(
      MigratedBaselinePreparationQuery migratedBaselinePreparationQuery, BaselineTarget preparationBaselineTarget) {
    return new BaselinePreparationAdapter(migratedBaselinePreparationQuery, preparationBaselineTarget);
  }

  @Bean
  public ScoringPolicyAdapter assessmentScoringPolicyAdapter(ExamScoringPolicyQuery examScoringPolicyQuery) {
    return new ScoringPolicyAdapter(examScoringPolicyQuery);
  }

  @Bean
  public AttemptService assessmentAttemptService(
      @Qualifier(RUNTIME_POOL) ContextBoundDataSource assessmentDataSource,
      @Qualifier(GRADER_POOL) ContextBoundDataSource assessmentGradingDataSource,
      BaselinePreparationAdapter assessmentBaselinePreparationAdapter,
      ScoringPolicyAdapter assessmentScoringPolicyAdapter,
      ObjectMapper objectMapper) {
    return new AttemptService(
        assessmentBaselinePreparationAdapter,
        assessmentScoringPolicyAdapter,
        new JdbcPinnedQuestionCatalog(assessmentDataSource.dataSource(), objectMapper),
        new JdbcGradingKeySource(assessmentGradingDataSource.dataSource()),
        new JdbcAttemptStore(assessmentDataSource.dataSource(), objectMapper),
        new JdbcTransactions(assessmentDataSource.dataSource()),
        Clock.systemUTC(),
        UUID::randomUUID);
  }

  /**
   * D-W9-7: the caller's migrated baseline Preparation, verified by {@link MigratedBaselinePreparationQuery}, with the
   * target's pinned ExamVersion. {@code NO_MIGRATED_BASELINE_PREPARATION} → empty (the attempt is refused with {@code
   * PREPARATION_NOT_ESTABLISHED}); an integrity violation or any other failure propagates (fail closed). The answer must
   * name the caller and the target's deterministic baseline id.
   */
  public static final class BaselinePreparationAdapter implements AttemptPreparationPort {

    private final MigratedBaselinePreparationQuery query;
    private final BaselineTarget target;

    public BaselinePreparationAdapter(MigratedBaselinePreparationQuery query, BaselineTarget target) {
      this.query = Objects.requireNonNull(query, "query");
      this.target = Objects.requireNonNull(target, "target");
    }

    @Override
    public Optional<PreparationPin> baselinePreparation(UUID userId) {
      Objects.requireNonNull(userId, "userId");
      GetMigratedBaselinePreparationResponse response;
      try {
        response = query.execute(userId);
      } catch (PlatformException failure) {
        if (MigratedBaselinePreparationQuery.NO_MIGRATED_BASELINE_PREPARATION.equals(failure.code())) return Optional.empty();
        throw failure;
      }
      if (response == null || !userId.toString().equals(response.getUserId())) {
        throw new IllegalStateException("the migrated baseline answer names another learner");
      }
      UUID preparationId = UUID.fromString(response.getPreparationId());
      if (!preparationId.equals(target.baselinePreparationId(userId))) {
        throw new IllegalStateException("the migrated baseline answer is not the target's deterministic baseline Preparation");
      }
      return Optional.of(new PreparationPin(preparationId, target.examVersionId()));
    }
  }

  /** D-W9-1: W9-K's immutable scoring policy of an ExamVersion, with the version's total question count. */
  public static final class ScoringPolicyAdapter implements ScoringPolicyPort {

    private final ExamScoringPolicyQuery query;

    public ScoringPolicyAdapter(ExamScoringPolicyQuery query) {
      this.query = Objects.requireNonNull(query, "query");
    }

    @Override
    public Optional<ScoringPolicyPin> find(UUID examVersionId) {
      Objects.requireNonNull(examVersionId, "examVersionId");
      return query
          .find(examVersionId)
          .map(
              result -> {
                ExamScoringPolicy policy = result.policy();
                if (policy.ruleKind() != ExamScoringPolicy.RuleKind.NET_WRONG_PENALTY) {
                  throw new IllegalStateException("unsupported scoring rule kind");
                }
                return new ScoringPolicyPin(
                    policy.id(), policy.policyHash(), policy.wrongAnswersPerDeduction(), policy.netScale(), result.totalQuestionCount());
              });
    }
  }

  /** True iff the Assessment runtime and grader pools, Preparation and Exam Catalog are all configured. */
  static final class AttemptEngineWired implements Condition {

    static final String[] JDBC_URL_KEYS = {
      "kpss.platform.assessment.datasource.jdbc-url",
      "kpss.platform.assessment.grading-datasource.jdbc-url",
      "kpss.platform.preparation.datasource.jdbc-url",
      "kpss.platform.examcatalog.datasource.jdbc-url"
    };

    @Override
    public boolean matches(ConditionContext context, AnnotatedTypeMetadata metadata) {
      var env = context.getEnvironment();
      for (String key : JDBC_URL_KEYS) {
        String url = env.getProperty(key);
        if (url == null || url.isBlank()) return false;
      }
      return true;
    }
  }
}
