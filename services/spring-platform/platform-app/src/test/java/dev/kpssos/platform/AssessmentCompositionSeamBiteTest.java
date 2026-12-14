package dev.kpssos.platform;

import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.lang.EvaluationResult;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * W9-A bite case of {@code SpringFoundationBoundaryTest.assessment_composition_reaches_other_contexts_only_through_their_seams}
 * (WAVE9_EXECUTION_BRIEF §2 T12, §4 W9-A). Kept in its OWN plain-JUnit class: {@code SpringFoundationBoundaryTest} is
 * {@code @AnalyzeClasses(DoNotIncludeTests)} and runs on the ArchUnit engine, which never executes plain {@code @Test}
 * methods, so a bite there would be skip-as-pass. This test imports {@code dev.kpssos.platform} WITH test classes, so the
 * rule sees the W9-A fixtures: every forbidden fixture is named in the violation report, and the two allowed-seams
 * control fixtures are not.
 */
class AssessmentCompositionSeamBiteTest {

  private static final String BITE = "dev.kpssos.platform.app.assessment.bite.";
  private static final String SNAPSHOT_BITE = "dev.kpssos.platform.app.assessment.snapshot.bite.";

  private static JavaClasses imported() {
    return new ClassFileImporter().importPackages("dev.kpssos.platform");
  }

  @Test
  void theSeamRuleBitesOnEveryForbiddenTargetAndSparesTheAllowedSeams() {
    JavaClasses imported = imported();
    assertThat(imported.contain(BITE + "AllowedCompositionSeamsBiteFixture")).as("the fixtures are imported (tests included)").isTrue();
    assertThat(imported.contain(SNAPSHOT_BITE + "SnapshotSeamsBiteFixture")).isTrue();

    EvaluationResult result =
        SpringFoundationBoundaryTest.assessment_composition_reaches_other_contexts_only_through_their_seams.evaluate(imported);
    assertThat(result.hasViolation()).isTrue();
    List<String> details = result.getFailureReport().getDetails();
    String report = String.join("\n", details);
    assertThat(report)
        .contains(BITE + "DeriverOutsideSnapshotBiteFixture")
        .contains(BITE + "SecretReaderBiteFixture")
        .contains(BITE + "SelectedPreparationBiteFixture")
        .contains(BITE + "QuestionBankRepositoryBiteFixture")
        .contains(BITE + "OtherCompositionBiteFixture")
        .contains(SNAPSHOT_BITE + "SnapshotSecretReaderBiteFixture")
        .contains("QuestionArtifactDeriver")
        .contains("PostgresQuestionVersionSecretReader")
        .contains("SelectedPreparationQuery")
        .contains("PostgresQuestionBankRepository")
        .contains("PlatformApplication")
        .contains("LearningModule");
    // the control fixtures: no violation line STARTS from them (their names may appear as targets of nothing)
    assertThat(details)
        .noneSatisfy(line -> assertThat(line).contains("<" + BITE + "AllowedCompositionSeamsBiteFixture"))
        .noneSatisfy(line -> assertThat(line).contains("<" + SNAPSHOT_BITE + "SnapshotSeamsBiteFixture"));
    assertThat(report).doesNotContain(BITE + "AllowedCompositionSeamsBiteFixture").doesNotContain(SNAPSHOT_BITE + "SnapshotSeamsBiteFixture");
  }

  @Test
  void theSeamRuleMatchesTheBriefCaseByCase() {
    JavaClasses imported = imported();
    var snapshotOrigin = imported.get(SNAPSHOT_BITE + "SnapshotSeamsBiteFixture");
    var otherOrigin = imported.get(BITE + "AllowedCompositionSeamsBiteFixture");

    // allowed from any app.assessment class
    for (String allowed :
        new String[] {
          "dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyQuery",
          "dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyQuery$Result",
          "dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicy",
          "dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery",
          "dev.kpssos.platform.preparation.BaselineTarget",
          "dev.kpssos.platform.account.MaterializationEligibilityQuery",
          "dev.kpssos.platform.curriculum.CurriculumRegistryRepository",
          "dev.kpssos.platform.curriculum.CurriculumVersion",
          "dev.kpssos.platform.curriculum.CurriculumSubject",
          "dev.kpssos.platform.curriculum.CurriculumTopic",
          "dev.kpssos.platform.foundation.persistence.ContextBoundDataSource",
          "dev.kpssos.platform.assessment.AssessmentSchema"
        }) {
      assertThat(SpringFoundationBoundaryTest.assessmentCompositionForbids(otherOrigin, imported.get(allowed))).as("allowed: %s", allowed).isFalse();
      assertThat(SpringFoundationBoundaryTest.assessmentCompositionForbids(snapshotOrigin, imported.get(allowed))).as("allowed: %s", allowed).isFalse();
    }
    // the Question Bank seams: allowed from the snapshot only
    for (String qb :
        new String[] {
          "dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver",
          "dev.kpssos.platform.questionbank.derivation.DerivedQuestionArtifacts",
          "dev.kpssos.platform.questionbank.derivation.SecureGradingArtifact",
          "dev.kpssos.platform.questionbank.delivery.AttemptServingQuestionSnapshot",
          "dev.kpssos.platform.questionbank.delivery.DeliveryOption",
          "dev.kpssos.platform.questionbank.delivery.LearnerQuestionArtifact",
          "dev.kpssos.platform.questionbank.domain.QuestionSubject",
          "dev.kpssos.platform.questionbank.domain.Difficulty",
          "dev.kpssos.platform.questionbank.domain.RationaleReleasePolicy"
        }) {
      assertThat(SpringFoundationBoundaryTest.assessmentCompositionForbids(snapshotOrigin, imported.get(qb))).as("snapshot -> %s", qb).isFalse();
      assertThat(SpringFoundationBoundaryTest.assessmentCompositionForbids(otherOrigin, imported.get(qb))).as("non-snapshot -> %s", qb).isTrue();
    }
    // forbidden everywhere
    for (String banned :
        new String[] {
          "dev.kpssos.platform.questionbank.derivation.PostgresQuestionVersionSecretReader",
          "dev.kpssos.platform.questionbank.PostgresQuestionBankRepository",
          "dev.kpssos.platform.questionbank.QuestionBankModule",
          "dev.kpssos.platform.preparation.SelectedPreparationQuery",
          "dev.kpssos.platform.preparation.PreparationService",
          "dev.kpssos.platform.account.AccountStandingRepository",
          "dev.kpssos.platform.curriculum.PostgresTopicConceptMappingRepository",
          "dev.kpssos.platform.examcatalog.ExamCatalogRepository",
          "dev.kpssos.platform.learning.LearningModule",
          "dev.kpssos.platform.app.PlatformApplication"
        }) {
      assertThat(SpringFoundationBoundaryTest.assessmentCompositionForbids(snapshotOrigin, imported.get(banned))).as("forbidden: %s", banned).isTrue();
      assertThat(SpringFoundationBoundaryTest.assessmentCompositionForbids(otherOrigin, imported.get(banned))).as("forbidden: %s", banned).isTrue();
    }
    imported.stream()
        .filter(c -> c.getPackageName().startsWith("dev.kpssos.platform.knowledgeengine") || c.getPackageName().startsWith("dev.kpssos.platform.planner"))
        .limit(20)
        .forEach(c -> assertThat(SpringFoundationBoundaryTest.assessmentCompositionForbids(snapshotOrigin, c)).as("KE / planner %s", c.getName()).isTrue());
  }
}
