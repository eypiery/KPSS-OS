package dev.kpssos.platform.app.assessment.snapshot;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchRule;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * W9-S (WAVE9_EXECUTION_BRIEF §2.1 T5 / T12, §4 W9-S "PinningArchTest"): ONLY {@code app.assessment.snapshot} reaches
 * {@code questionbank..}, and only the T12 types; the Assessment module ({@code dev.kpssos.platform.assessment..},
 * attempt-time code included) never reaches the Question Bank at all. A bite check proves the rules are live: the
 * snapshot supplier really depends on the deriver, and a synthetic violation is reported.
 */
class PinningArchTest {

  /** The T12 list of Question Bank types {@code app.assessment.snapshot} may name (nested {@code $} classes included). */
  static final Set<String> T12_QUESTIONBANK_TYPES =
      Set.of(
          "dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver",
          "dev.kpssos.platform.questionbank.derivation.DerivedQuestionArtifacts",
          "dev.kpssos.platform.questionbank.derivation.SecureGradingArtifact",
          "dev.kpssos.platform.questionbank.delivery.AttemptServingQuestionSnapshot",
          "dev.kpssos.platform.questionbank.delivery.DeliveryOption",
          "dev.kpssos.platform.questionbank.delivery.LearnerQuestionArtifact",
          "dev.kpssos.platform.questionbank.domain.QuestionSubject",
          "dev.kpssos.platform.questionbank.domain.Difficulty",
          "dev.kpssos.platform.questionbank.domain.RationaleReleasePolicy");

  private static final JavaClasses MAIN =
      new ClassFileImporter()
          .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
          .importPackages("dev.kpssos.platform.app", "dev.kpssos.platform.assessment");

  static final DescribedPredicate<JavaClass> QUESTIONBANK_OUTSIDE_T12 =
      new DescribedPredicate<>("a questionbank type outside the T12 list") {
        @Override
        public boolean test(JavaClass c) {
          if (!c.getPackageName().startsWith("dev.kpssos.platform.questionbank")) return false;
          String name = c.getName();
          int nested = name.indexOf('$');
          return !T12_QUESTIONBANK_TYPES.contains(nested < 0 ? name : name.substring(0, nested));
        }
      };

  static final ArchRule MODULE_NEVER_REACHES_QUESTION_BANK =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.assessment..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("dev.kpssos.platform.questionbank..")
          .as("the Assessment module (attempt-time code included) never reaches the Question Bank");

  static final ArchRule ONLY_SNAPSHOT_REACHES_QUESTION_BANK =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.app.assessment..")
          .and()
          .resideOutsideOfPackage("dev.kpssos.platform.app.assessment.snapshot..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("dev.kpssos.platform.questionbank..")
          .allowEmptyShould(true)
          .as("only app.assessment.snapshot reaches questionbank..");

  static final ArchRule SNAPSHOT_REACHES_ONLY_T12_TYPES =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.app.assessment.snapshot..")
          .should()
          .dependOnClassesThat(QUESTIONBANK_OUTSIDE_T12)
          .as("app.assessment.snapshot names only the T12 Question Bank types");

  @Test
  void theAssessmentModuleNeverReachesTheQuestionBank() {
    MODULE_NEVER_REACHES_QUESTION_BANK.check(MAIN);
  }

  @Test
  void onlyTheSnapshotCompositionReachesTheQuestionBank() {
    ONLY_SNAPSHOT_REACHES_QUESTION_BANK.check(MAIN);
  }

  @Test
  void theSnapshotCompositionNamesOnlyTheT12Types() {
    SNAPSHOT_REACHES_ONLY_T12_TYPES.check(MAIN);
  }

  @Test
  void theRulesBite() {
    // live: the supplier really reaches the deriver, so the rules above are not vacuous
    classes()
        .that()
        .haveFullyQualifiedName(QuestionArtifactSupplier.class.getName())
        .should()
        .dependOnClassesThat()
        .haveFullyQualifiedName("dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver")
        .check(MAIN);
    // the predicate bites: a non-T12 derivation type is detected, a T12 type and its nested classes are not (looked up by
    // name, so this test names no forbidden type itself)
    JavaClasses derivation = new ClassFileImporter().importPackages("dev.kpssos.platform.questionbank.derivation", "dev.kpssos.platform.questionbank.delivery");
    assertThat(QUESTIONBANK_OUTSIDE_T12.test(derivation.get("dev.kpssos.platform.questionbank.derivation.PostgresQuestionVersionSecretReader"))).isTrue();
    assertThat(QUESTIONBANK_OUTSIDE_T12.test(derivation.get("dev.kpssos.platform.questionbank.derivation.QuestionVersionSecretReader"))).isTrue();
    assertThat(QUESTIONBANK_OUTSIDE_T12.test(derivation.get("dev.kpssos.platform.questionbank.delivery.LearnerQuestionDelivery"))).isTrue();
    assertThat(QUESTIONBANK_OUTSIDE_T12.test(derivation.get("dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver"))).isFalse();
    assertThat(QUESTIONBANK_OUTSIDE_T12.test(derivation.get("dev.kpssos.platform.questionbank.delivery.AttemptServingQuestionSnapshot"))).isFalse();
    assertThat(QUESTIONBANK_OUTSIDE_T12.test(MAIN.get(QuestionArtifactSupplier.class.getName()))).as("not a questionbank type").isFalse();
  }
}
