package dev.kpssos.platform.app.learning;

import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

/**
 * W7-H — "rules on empty packages are non-vacuous" (WAVE7_EXECUTION_BRIEF §3.4a item 7): W7-A's {@code app.learning} /
 * {@code curriculum.learningmap} boundary rules use {@code allowEmptyShould(true)}, so this plain JUnit test asserts that
 * each Wave 7 composition package holds at least one MAIN class at the R2 gate ({@code app.learning}: W7-H; {@code
 * app.learning.parity}: W7-K's CLI; {@code curriculum.learningmap}: W7-H).
 */
class Wave7CompositionPackagesNotEmptyTest {

  private static final JavaClasses MAIN = new ClassFileImporter().withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS).importPackages("dev.kpssos.platform");

  private static long mainClassesDirectlyIn(String pkg) {
    return MAIN.stream().filter(c -> c.getPackageName().equals(pkg)).filter(c -> !c.isAnonymousClass()).map(JavaClass::getName).distinct().count();
  }

  @Test
  void app_learning_holds_main_classes() {
    assertThat(mainClassesDirectlyIn("dev.kpssos.platform.app.learning")).isGreaterThanOrEqualTo(1);
  }

  @Test
  void app_learning_parity_holds_main_classes() {
    assertThat(mainClassesDirectlyIn("dev.kpssos.platform.app.learning.parity")).isGreaterThanOrEqualTo(1);
  }

  @Test
  void curriculum_learningmap_holds_main_classes() {
    assertThat(mainClassesDirectlyIn("dev.kpssos.platform.curriculum.learningmap")).isGreaterThanOrEqualTo(1);
  }
}
