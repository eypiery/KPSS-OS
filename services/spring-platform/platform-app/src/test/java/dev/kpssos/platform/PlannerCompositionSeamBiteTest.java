package dev.kpssos.platform;

import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.lang.EvaluationResult;
import org.junit.jupiter.api.Test;

/**
 * W8-A bite case of {@code SpringFoundationBoundaryTest.planner_composition_reaches_other_contexts_only_through_their_seams}
 * (WAVE8_EXECUTION_BRIEF §4 W8-A). Kept in its OWN plain-JUnit class: {@code SpringFoundationBoundaryTest} is {@code
 * @AnalyzeClasses(DoNotIncludeTests)} and runs on the ArchUnit engine, which never executes plain {@code @Test} methods, so
 * a bite there would be skip-as-pass. This test imports {@code dev.kpssos.platform} WITH test classes, so the rule sees the
 * W8-A fixtures in {@code dev.kpssos.platform.app.planner.bite}: the three forbidden fixtures must each be named in the
 * violation report (violations non-empty), and the allowed-seams control fixture must not be.
 */
class PlannerCompositionSeamBiteTest {

  private static final String BITE = "dev.kpssos.platform.app.planner.bite.";

  @Test
  void theSeamRuleBitesOnEveryForbiddenTargetAndSparesTheAllowedSeams() {
    JavaClasses imported = new ClassFileImporter().importPackages("dev.kpssos.platform");
    assertThat(imported.contain(BITE + "AllowedSeamsBiteFixture")).as("the fixtures are imported (tests included)").isTrue();

    EvaluationResult result = SpringFoundationBoundaryTest.planner_composition_reaches_other_contexts_only_through_their_seams.evaluate(imported);
    assertThat(result.hasViolation()).isTrue();
    String report = String.join("\n", result.getFailureReport().getDetails());
    assertThat(report)
        .contains(BITE + "PreparationServiceBiteFixture")
        .contains(BITE + "CurriculumRepositoryBiteFixture")
        .contains(BITE + "LearningPortBiteFixture")
        .contains("PreparationService")
        .contains("PostgresTopicConceptMappingRepository")
        .contains("ProgressBaselinePort")
        .doesNotContain(BITE + "AllowedSeamsBiteFixture");
  }

  @Test
  void theSeamPredicateMatchesTheBriefCaseByCase() {
    JavaClasses imported = new ClassFileImporter().importPackages("dev.kpssos.platform");
    var forbidden = SpringFoundationBoundaryTest.PLANNER_COMPOSITION_FORBIDDEN_TARGET;
    // allowed seams (W7-H's committed binding classes, minus the concept-mapping seams a topic-keyed Planner does not use)
    for (String allowed :
        new String[] {
          "dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery",
          "dev.kpssos.platform.preparation.BaselineTarget",
          "dev.kpssos.platform.curriculum.learningmap.LearningMapAssembly",
          "dev.kpssos.platform.curriculum.learningmap.LegacyTopicReferenceResolver",
          "dev.kpssos.platform.curriculum.learningmap.LegacyTopicReference",
          "dev.kpssos.platform.curriculum.CurriculumIdentity",
          "dev.kpssos.platform.account.MaterializationEligibilityQuery",
          "dev.kpssos.platform.planner.port.PlannerBaselinePort",
          "dev.kpssos.platform.planner.PlannerModule",
          "dev.kpssos.platform.foundation.persistence.ContextBoundDataSource"
        }) {
      assertThat(forbidden.test(imported.get(allowed))).as("allowed: %s", allowed).isFalse();
    }
    // forbidden targets, one per predicate clause
    for (String banned :
        new String[] {
          "dev.kpssos.platform.preparation.PreparationService",
          "dev.kpssos.platform.curriculum.PostgresTopicConceptMappingRepository",
          "dev.kpssos.platform.curriculum.TopicConceptMappingLookup",
          "dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityQueryService",
          "dev.kpssos.platform.learning.port.ProgressBaselinePort",
          "dev.kpssos.platform.learning.LearningModule",
          "dev.kpssos.platform.account.AccountStandingRepository",
          "dev.kpssos.platform.app.learning.LearningCompositionConfiguration",
          "dev.kpssos.platform.app.curriculum.KnowledgeEngineConceptCatalogs",
          "dev.kpssos.platform.app.PlatformApplication"
        }) {
      assertThat(forbidden.test(imported.get(banned))).as("forbidden: %s", banned).isTrue();
    }
    imported.stream()
        .filter(c -> c.getPackageName().startsWith("dev.kpssos.platform.examcatalog") || c.getPackageName().startsWith("dev.kpssos.platform.questionbank"))
        .limit(20)
        .forEach(c -> assertThat(forbidden.test(c)).as("examcatalog / questionbank %s", c.getName()).isTrue());
  }
}
