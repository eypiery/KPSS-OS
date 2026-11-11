package dev.kpssos.platform.app.bootstrap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import dev.kpssos.platform.curriculum.CurriculumPublicationService;
import dev.kpssos.platform.curriculum.LegacyCurriculumSource;
import dev.kpssos.platform.examcatalog.ExamCatalogPublicationService;
import dev.kpssos.platform.examcatalog.KpssExamSource;
import dev.kpssos.platform.preparation.BaselineMigrationService;
import dev.kpssos.platform.preparation.LegacyLearnerSource;
import dev.kpssos.platform.preparation.PreparationReconciliationService;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.mock.env.MockEnvironment;

/**
 * Wave 3 gap S1 — the local bootstrap's production fence, at BOTH layers: the command refuses outside the strict
 * non-production allowlist before touching any source or service, and the wiring condition is false in production,
 * for an unknown / blank environment, without the flag, or without all three Wave 3 contexts.
 */
class LocalBootstrapFenceTest {

  private final CurriculumPublicationService curriculum = mock(CurriculumPublicationService.class);
  private final LegacyCurriculumSource curriculumSource = mock(LegacyCurriculumSource.class);
  private final ExamCatalogPublicationService exam = mock(ExamCatalogPublicationService.class);
  private final KpssExamSource examSource = mock(KpssExamSource.class);
  private final BaselineMigrationService migration = mock(BaselineMigrationService.class);
  private final PreparationReconciliationService reconciliation = mock(PreparationReconciliationService.class);
  private final LegacyLearnerSource learners = mock(LegacyLearnerSource.class);

  private LocalBootstrapCommand command(String environment) {
    return new LocalBootstrapCommand(
        environment, "canonical-json", curriculum, curriculumSource, exam, examSource, migration, reconciliation, learners, 50);
  }

  @Test
  void theCommandRefusesOutsideTheNonProductionAllowlist_beforeAnythingIsTouched() {
    for (String environment : Arrays.asList("production", "prod", "staging", "PRODUCTION ", "", " ", "it", "locale", null)) {
      assertThatThrownBy(() -> command(environment).run("local-bootstrap"))
          .as("environment %s", environment)
          .isInstanceOf(LocalBootstrapRefusedException.class);
    }
    verifyNoInteractions(curriculum, curriculumSource, exam, examSource, migration, reconciliation, learners);
  }

  @Test
  void theBatchSizeIsBounded() {
    assertThatThrownBy(
            () -> new LocalBootstrapCommand("local", "canonical-json", curriculum, curriculumSource, exam, examSource, migration, reconciliation, learners, 0))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(
            () -> new LocalBootstrapCommand("local", "canonical-json", curriculum, curriculumSource, exam, examSource, migration, reconciliation, learners, 501))
        .isInstanceOf(IllegalArgumentException.class);
  }

  private static boolean wired(MockEnvironment env) {
    ConditionContext context = mock(ConditionContext.class);
    when(context.getEnvironment()).thenReturn(env);
    return new LocalBootstrapEnabledCondition().matches(context, null);
  }

  private static MockEnvironment allContexts(String environment, String enabled) {
    MockEnvironment env = new MockEnvironment();
    if (environment != null) env.setProperty("kpss.platform.environment", environment);
    if (enabled != null) env.setProperty("kpss.platform.bootstrap.local.enabled", enabled);
    env.setProperty("kpss.platform.curriculum.datasource.jdbc-url", "jdbc:postgresql://127.0.0.1:5432/x");
    env.setProperty("kpss.platform.examcatalog.datasource.jdbc-url", "jdbc:postgresql://127.0.0.1:5432/x");
    env.setProperty("kpss.platform.preparation.datasource.jdbc-url", "jdbc:postgresql://127.0.0.1:5432/x");
    return env;
  }

  @Test
  void theWiringExistsOnlyWithTheFlagInANonProductionEnvironmentWithAllThreeContexts() {
    assertThat(wired(allContexts("local", "true"))).isTrue();
    assertThat(wired(allContexts("test", "true"))).isTrue();

    assertThat(wired(allContexts("production", "true"))).isFalse();
    assertThat(wired(allContexts("staging", "true"))).isFalse();
    assertThat(wired(allContexts("", "true"))).isFalse();
    assertThat(wired(allContexts(null, "true"))).as("no environment configured is treated as production").isFalse();
    assertThat(wired(allContexts("local", null))).as("disabled by default").isFalse();
    assertThat(wired(allContexts("local", "false"))).isFalse();

    MockEnvironment missingPreparation = allContexts("local", "true");
    missingPreparation.setProperty("kpss.platform.preparation.datasource.jdbc-url", "");
    assertThat(wired(missingPreparation)).isFalse();
  }
}
