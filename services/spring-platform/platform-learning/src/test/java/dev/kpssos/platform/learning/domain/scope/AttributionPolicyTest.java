package dev.kpssos.platform.learning.domain.scope;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.EvaluationResult;
import dev.kpssos.platform.learning.domain.sr.GlobalSrKey;
import dev.kpssos.platform.learning.domain.sr.GlobalSrStateDraft;
import dev.kpssos.platform.learning.port.PreparationScope;
import java.lang.reflect.Field;
import java.lang.reflect.RecordComponent;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-D2 — {@link AttributionPolicy} over {@link PreparationScope} (WAVE7_EXECUTION_BRIEF §2 T8, §4 W7-D2
 * {@code AttributionPolicyTest}): Attributed → the exact baseline id and pins; NoBaseline parks; IntegrityViolation
 * quarantines; ArchUnit (plain JUnit, so it runs): {@code domain.scope} has no type named {@code *Selected*} and names
 * none; the GLK / GSR records expose no Preparation key.
 */
class AttributionPolicyTest {

  private static final UUID PREPARATION = UUID.fromString("5f2b1c9e-0d7a-4e3b-9c21-7a6b5d4c3e21");
  private static final UUID CURRICULUM = UUID.fromString("0b6f5e2d-1c3a-4b9e-8d7f-6a5c4b3a2918");
  private static final UUID EXAM = UUID.fromString("9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d");

  private static final JavaClasses DOMAIN = new ClassFileImporter()
      .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
      .importPackages("dev.kpssos.platform.learning.domain");

  private final AttributionPolicy policy = new AttributionPolicy();

  @Test
  void attributed_maps_to_exactly_the_baseline_preparation_and_its_pins() {
    AttributionDecision d = policy.decide(new PreparationScope.Attributed(PREPARATION, CURRICULUM, EXAM));
    assertThat(d).isEqualTo(new AttributionDecision.Attribute(PREPARATION, CURRICULUM, EXAM));
  }

  @Test
  void no_baseline_parks_the_learner() {
    assertThat(policy.decide(new PreparationScope.NoBaseline()))
        .isEqualTo(new AttributionDecision.Park(AttributionRejection.NO_BASELINE));
  }

  @Test
  void an_integrity_violation_quarantines_the_learner_with_its_reason_token() {
    assertThat(policy.decide(new PreparationScope.IntegrityViolation("PIN_MISMATCH")))
        .isEqualTo(new AttributionDecision.Quarantine(AttributionRejection.INTEGRITY_VIOLATION, "PIN_MISMATCH"));
  }

  @Test
  void a_null_scope_and_mismatched_reasons_fail_closed() {
    assertThatThrownBy(() -> policy.decide(null)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> new AttributionDecision.Park(AttributionRejection.INTEGRITY_VIOLATION));
    assertThatThrownBy(() -> new AttributionDecision.Quarantine(AttributionRejection.NO_BASELINE, "X"));
    assertThat(AttributionRejection.values()).extracting(Enum::name).containsExactly("NO_BASELINE", "INTEGRITY_VIOLATION");
  }

  @Test
  void domain_scope_has_no_selected_type_and_names_none() {
    assertThat(DOMAIN.stream().filter(c -> c.getPackageName().endsWith(".domain.scope"))).isNotEmpty();
    ArchRule noSelectedType = noClasses().that().resideInAPackage("..learning.domain.scope..")
        .should().haveSimpleNameContaining("Selected");
    ArchRule namesNoSelectedType = noClasses().that().resideInAPackage("..learning.domain.scope..")
        .should().dependOnClassesThat().haveSimpleNameContaining("Selected");
    for (ArchRule rule : List.of(noSelectedType, namesNoSelectedType)) {
      EvaluationResult result = rule.evaluate(DOMAIN);
      assertThat(result.hasViolation()).as(result.getFailureReport().toString()).isFalse();
    }
    // both rules bite: a scope-package class named *Selected*, and one naming it, are reported
    JavaClasses bite = new ClassFileImporter().importClasses(SelectedProbe.class, ProbeHolder.class);
    EvaluationResult typeBite = noSelectedType.evaluate(bite);
    assertThat(typeBite.hasViolation()).isTrue();
    assertThat(typeBite.getFailureReport().toString()).contains("SelectedProbe");
    EvaluationResult dependencyBite = namesNoSelectedType.evaluate(bite);
    assertThat(dependencyBite.hasViolation()).isTrue();
    assertThat(dependencyBite.getFailureReport().toString()).contains("ProbeHolder");
  }

  @Test
  void glk_and_gsr_records_expose_no_preparation_key() {
    List<String> checked = new ArrayList<>();
    for (JavaClass c : DOMAIN) {
      String pkg = c.getPackageName();
      if (!(pkg.endsWith(".domain.sr") || pkg.endsWith(".domain.glk"))) continue;
      Class<?> type = c.reflect();
      if (type.isRecord()) {
        for (RecordComponent rc : type.getRecordComponents()) {
          assertThat(rc.getName().toLowerCase(Locale.ROOT)).as(type.getName()).doesNotContain("preparation");
        }
      }
      for (Field f : type.getDeclaredFields()) {
        assertThat(f.getName().toLowerCase(Locale.ROOT)).as(type.getName()).doesNotContain("preparation");
      }
      checked.add(type.getSimpleName());
    }
    // non-vacuous: the GSR key and state records are among the checked types
    assertThat(checked).contains(GlobalSrKey.class.getSimpleName(), GlobalSrStateDraft.class.getSimpleName());
    assertThat(GlobalSrKey.class.getRecordComponents()).extracting(RecordComponent::getName)
        .containsExactly("userId", "conceptId");
  }

  /** Bite fixtures only (test sources, package domain.scope; the real evaluation imports main classes only). */
  static final class SelectedProbe {}

  static final class ProbeHolder {
    SelectedProbe probe;
  }
}
