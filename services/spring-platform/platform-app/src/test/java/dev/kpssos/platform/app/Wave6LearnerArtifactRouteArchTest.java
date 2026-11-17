package dev.kpssos.platform.app;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.AccessTarget;
import com.tngtech.archunit.core.domain.JavaAccess;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.JavaModifier;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * W6-T (WAVE6_EXECUTION_BRIEF §4 W6-T; D-W6-13) — the learner-artifact route has no path to the answer-key plane. The four
 * W6-T classes depend on no secret-plane type ({@code QuestionVersionSecretReader}, {@code
 * PostgresQuestionVersionSecretReader}, {@code QuestionVersionSecretRecord}, {@code SecureGradingArtifact}, {@code
 * DerivedQuestionArtifacts}), on no instance member or constructor of {@code QuestionArtifactDeriver} (only its STATIC
 * {@code learner}), on no attempt-serving snapshot (Wave 9) and on nothing in {@code knowledgeengine..}. Plain JUnit over
 * an ArchUnit import.
 */
class Wave6LearnerArtifactRouteArchTest {

  private static final JavaClasses MAIN =
      new ClassFileImporter().withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS).importPackages("dev.kpssos.platform");

  private static final Set<String> T_CLASSES =
      Set.of(
          "dev.kpssos.platform.app.questionbank.PublishedLearnerArtifactReader",
          "dev.kpssos.platform.app.questionbank.LearnerQuestionArtifactController",
          "dev.kpssos.platform.app.questionbank.LearnerArtifactCallerPolicy",
          "dev.kpssos.platform.app.questionbank.LearnerQuestionArtifactRouteConfiguration");

  private static final Set<String> SECRET_PLANE =
      Set.of(
          "dev.kpssos.platform.questionbank.derivation.QuestionVersionSecretReader",
          "dev.kpssos.platform.questionbank.derivation.PostgresQuestionVersionSecretReader",
          "dev.kpssos.platform.questionbank.derivation.QuestionVersionSecretRecord",
          "dev.kpssos.platform.questionbank.derivation.SecureGradingArtifact",
          "dev.kpssos.platform.questionbank.derivation.DerivedQuestionArtifacts",
          "dev.kpssos.platform.questionbank.delivery.AttemptServingQuestionSnapshot",
          "dev.kpssos.platform.app.questionbank.UnconfiguredSecureAnswerKeyReader");

  private static final String DERIVER = "dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver";

  private static final DescribedPredicate<JavaClass> THE_T_CLASSES =
      DescribedPredicate.describe("are the four W6-T classes", (JavaClass c) -> T_CLASSES.contains(c.getName()));

  @Test
  void allFourClassesExist() {
    assertThat(MAIN.stream().filter(c -> T_CLASSES.contains(c.getName())).count()).isEqualTo(T_CLASSES.size());
  }

  @Test
  void theRouteDependsOnNoSecretPlaneType() {
    noClasses()
        .that(THE_T_CLASSES)
        .should()
        .dependOnClassesThat(DescribedPredicate.describe("a secret-plane / attempt-serving type", (JavaClass c) -> SECRET_PLANE.contains(c.getName())))
        .because("D-W6-13 / decision T6: the learner artifact is derived from the learner-safe row only")
        .check(MAIN);
  }

  @Test
  void theRouteUsesOnlyTheStaticLearnerDerivation() {
    List<String> offending = new ArrayList<>();
    int learnerCalls = 0;
    for (JavaClass c : MAIN) {
      if (!T_CLASSES.contains(c.getName())) continue;
      for (JavaAccess<?> access : c.getAccessesFromSelf()) {
        AccessTarget target = access.getTarget();
        if (!target.getOwner().getName().equals(DERIVER)) continue;
        boolean staticLearner =
            target.getName().equals("learner")
                && target.resolveMember().map(m -> m.getModifiers().contains(JavaModifier.STATIC)).orElse(false);
        if (staticLearner) {
          learnerCalls++;
        } else {
          offending.add(access.getDescription());
        }
      }
    }
    assertThat(offending).as("accesses to QuestionArtifactDeriver other than the static learner(..)").isEmpty();
    assertThat(learnerCalls).as("the reader derives through the static learner(..)").isGreaterThanOrEqualTo(1);
  }

  @Test
  void theRouteDependsOnNothingInTheKnowledgeEngine() {
    noClasses()
        .that(THE_T_CLASSES)
        .should()
        .dependOnClassesThat()
        .resideInAPackage("dev.kpssos.platform.knowledgeengine..")
        .check(MAIN);
  }

  @Test
  void theRouteNeverTakesTheDeriverOrTheSecureDataSourceBean() {
    // the configuration takes the learner-safe reader by qualifier; no field / parameter / call names the secure plane beans
    noClasses()
        .that(THE_T_CLASSES)
        .should()
        .dependOnClassesThat()
        .haveFullyQualifiedName("dev.kpssos.platform.foundation.persistence.ContextBoundDataSource")
        .because("the route reaches the learner-safe plane only through questionBankPublishedQuestionVersionReader")
        .check(MAIN);
  }
}
