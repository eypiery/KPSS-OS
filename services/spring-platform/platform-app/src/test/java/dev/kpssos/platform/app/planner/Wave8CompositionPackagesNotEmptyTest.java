package dev.kpssos.platform.app.planner;

import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

/**
 * W8-H — "rules on empty packages are non-vacuous" (WAVE8_EXECUTION_BRIEF §3.4a): W8-A's {@code app.planner..} boundary
 * rules use {@code allowEmptyShould(true)}, so this plain JUnit test asserts that each Wave 8 composition package holds at
 * least one MAIN class at the R2 gate ({@code app.planner}: W8-H; {@code app.planner.parity}: W8-K's CLI).
 *
 * <p>Authored by W8-H; green only once W8-K's {@code app.planner.parity} exists, so the lead commits this file in W8-K's
 * commit, never in W8-H's (W6-ST / {@code PreparationTransportStructureTest} precedent) — nothing red is committed.
 */
class Wave8CompositionPackagesNotEmptyTest {

  private static final JavaClasses MAIN = new ClassFileImporter().withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS).importPackages("dev.kpssos.platform");

  private static long mainClassesDirectlyIn(String pkg) {
    return MAIN.stream().filter(c -> c.getPackageName().equals(pkg)).filter(c -> !c.isAnonymousClass()).map(JavaClass::getName).distinct().count();
  }

  @Test
  void app_planner_holds_main_classes() {
    assertThat(mainClassesDirectlyIn("dev.kpssos.platform.app.planner")).isGreaterThanOrEqualTo(1);
  }

  @Test
  void app_planner_parity_holds_main_classes() {
    assertThat(mainClassesDirectlyIn("dev.kpssos.platform.app.planner.parity")).isGreaterThanOrEqualTo(1);
  }
}
