package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.app.assessment.AssessmentCompositionConfiguration;
import dev.kpssos.platform.app.learning.W7hPlatformStack;
import dev.kpssos.platform.assessment.application.AttemptRefusal;
import dev.kpssos.platform.assessment.application.AttemptRefusedException;
import dev.kpssos.platform.assessment.application.AttemptService;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.context.ConfigurableApplicationContext;

/**
 * W9-E "off by default" and composition wiring of the attempt engine (WAVE9_EXECUTION_BRIEF §3.6, §4 W9-E
 * "Wave9AttemptEngineAppIT: flags off → no bean"), booting the REAL application against PostgreSQL 17 (every committed
 * migration). Reuses W7-H's committed {@link W7hPlatformStack} read-only (container, base properties, start).
 *
 * <ul>
 *   <li>the default boot carries no attempt-engine bean and no Assessment pool;
 *   <li>Assessment runtime + Preparation + Exam Catalog set but NO grader pool → the context starts and the attempt
 *       engine stays absent (it never falls back to the runtime pool for keys);
 *   <li>every pool set → {@link AttemptService} and its two T12 adapters exist, and a learner without a migrated baseline
 *       Preparation is refused {@code PREPARATION_NOT_ESTABLISHED} through the real {@code
 *       MigratedBaselinePreparationQuery} (nothing written).
 * </ul>
 */
class Wave9AttemptEngineAppIT {

  private static final String ASSESSMENT_ROLE = "kpss_assessment_app";
  private static final String GRADER_ROLE = "kpss_assessment_grader";
  private static final String EXAM_CATALOG_ROLE = "kpss_exam_catalog_app";

  private static final Class<?>[] ENGINE_TYPES = {
    AssessmentCompositionConfiguration.class,
    AttemptService.class,
    AssessmentCompositionConfiguration.BaselinePreparationAdapter.class,
    AssessmentCompositionConfiguration.ScoringPolicyAdapter.class
  };

  private static W7hPlatformStack stack;
  private static String db;

  @BeforeAll
  static void provision() {
    stack = new W7hPlatformStack();
    // the context roles exist BEFORE the migrations run, so V010 / V021 grant them
    String admin = stack.urlOf("kpss_platform_w7h");
    for (String role : List.of(ASSESSMENT_ROLE, GRADER_ROLE, EXAM_CATALOG_ROLE)) {
      stack.exec(admin, "CREATE ROLE " + role + " LOGIN PASSWORD '" + W7hPlatformStack.PW + "'");
    }
    db = stack.migratedDatabase("w9e_attempt_engine");
  }

  @AfterAll
  static void stop() {
    if (stack != null) stack.close();
  }

  private static void assertAbsent(ConfigurableApplicationContext context) {
    for (Class<?> type : ENGINE_TYPES) {
      assertThat(context.getBeanNamesForType(type)).as("must carry no %s", type.getSimpleName()).isEmpty();
    }
  }

  private static void grader(Map<String, String> p) {
    p.put("kpss.platform.assessment.grading-datasource.jdbc-url", db);
    p.put("kpss.platform.assessment.grading-datasource.username", GRADER_ROLE);
    p.put("kpss.platform.assessment.grading-datasource.password", W7hPlatformStack.PW);
  }

  private static Map<String, String> withoutGrader() {
    Map<String, String> p = stack.baseProperties(db, "test");
    W7hPlatformStack.context(p, "assessment", db, ASSESSMENT_ROLE);
    W7hPlatformStack.context(p, "preparation", db, W7hPlatformStack.PREPARATION_ROLE);
    W7hPlatformStack.context(p, "examcatalog", db, EXAM_CATALOG_ROLE);
    return p;
  }

  @Test
  void theDefaultBootWiresNoAttemptEngineAndNoAssessmentPool() {
    try (ConfigurableApplicationContext context = W7hPlatformStack.start(stack.baseProperties(db, "test"))) {
      assertAbsent(context);
      assertThat(context.containsBean(AssessmentCompositionConfiguration.RUNTIME_POOL)).isFalse();
      assertThat(context.containsBean(AssessmentCompositionConfiguration.GRADER_POOL)).isFalse();
    }
  }

  @Test
  void withoutTheGraderPoolTheContextStartsAndTheAttemptEngineStaysAbsent() {
    try (ConfigurableApplicationContext context = W7hPlatformStack.start(withoutGrader())) {
      assertAbsent(context);
      assertThat(context.containsBean(AssessmentCompositionConfiguration.RUNTIME_POOL)).isTrue();
      assertThat(context.containsBean(AssessmentCompositionConfiguration.GRADER_POOL)).isFalse();
    }
  }

  @Test
  void everyPoolSetWiresTheEngineAndALearnerWithoutABaselineIsRefused() {
    Map<String, String> p = withoutGrader();
    grader(p);
    try (ConfigurableApplicationContext context = W7hPlatformStack.start(p)) {
      for (Class<?> type : ENGINE_TYPES) {
        assertThat(context.getBeanNamesForType(type)).as("present: %s", type.getSimpleName()).hasSize(1);
      }
      AttemptService service = context.getBean(AttemptService.class);
      UUID learner = UUID.fromString("00000000-0000-4000-8000-00000009e001");
      assertThatThrownBy(() -> service.start(learner, List.of(UUID.fromString("00000000-0000-4000-8000-00000009e002"))))
          .isInstanceOfSatisfying(AttemptRefusedException.class, e -> assertThat(e.refusal()).isEqualTo(AttemptRefusal.PREPARATION_NOT_ESTABLISHED));
      assertThat(stack.count(db, "SELECT count(*) FROM assessment.attempt")).isZero();
    }
  }
}
