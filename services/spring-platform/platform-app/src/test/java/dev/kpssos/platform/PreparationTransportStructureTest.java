package dev.kpssos.platform;

import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * W4-C — the structural (non-ArchUnit-engine) half of the Preparation transport fence. Kept in its OWN class because a class
 * annotated {@code @AnalyzeClasses} runs on the ArchUnit engine, which never executes plain {@code @Test} methods. The
 * ArchUnit rules live in {@link PreparationTransportFenceTest}.
 */
class PreparationTransportStructureTest {

  /**
   * The set of REST controllers in the whole Spring platform is closed and known. W4-G added exactly ONE name — the
   * read-only Account Lifecycle materialization-eligibility adapter (see {@code AccountMaterializationTransportFenceTest}
   * / {@code AccountMaterializationTransportStructureTest}, which pin that adapter's own shape). Wave 3 gap S3 added
   * exactly ONE more — the GET-only, BFF-workload + delegated-user selected-Preparation adapter (pinned by
   * {@code PreparationTransportFenceTest} and {@code SelectedPreparationTransportIT}). Wave 6 (WAVE6_EXECUTION_BRIEF §2 T3,
   * §4 W6-S / W6-T) added exactly TWO more, both internal, content-api-only and OFF BY DEFAULT: the Knowledge Engine
   * content-version delivery adapter ({@code ContentVersionDeliveryController}, W6-S) and the Question Bank learner-artifact
   * adapter ({@code LearnerQuestionArtifactController}, W6-T) (pinned by {@code Wave6DeliveryRouteArchTest} / {@code
   * Wave6LearnerArtifactRouteArchTest} and their AppITs).
   */
  @Test
  void theOnlyRestControllersInThePlatformAreHealthTheGatedProbeTheBaselineAdapterAndTheEligibilityAdapter() {
    Set<String> controllers =
        new ClassFileImporter()
            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("dev.kpssos.platform")
            .stream()
            .filter(c -> c.isAnnotatedWith(org.springframework.web.bind.annotation.RestController.class) || c.isAnnotatedWith(org.springframework.stereotype.Controller.class))
            .map(JavaClass::getName)
            .collect(Collectors.toCollection(TreeSet::new));

    assertThat(controllers)
        .containsExactly(
            "dev.kpssos.platform.app.account.MaterializationEligibilityController",
            "dev.kpssos.platform.app.assessment.transport.AssessmentResultsController",
            "dev.kpssos.platform.app.assessment.transport.AttemptController",
            "dev.kpssos.platform.app.knowledgeengine.ContentVersionDeliveryController",
            "dev.kpssos.platform.app.preparation.MigratedBaselinePreparationController",
            "dev.kpssos.platform.app.preparation.SelectedPreparationController",
            "dev.kpssos.platform.app.probe.AuthProbeController",
            "dev.kpssos.platform.app.questionbank.LearnerQuestionArtifactController",
            "dev.kpssos.platform.foundation.health.HealthController");
  }

  /**
   * W3-OWN-4 (decided 2026-11-11 by delegated owner authority): the contract {@code preparation.get-selected-preparation.v1.json}
   * BINDS its transport to this route, so it is ON by default whenever the Preparation datasource is wired. The boolean
   * flag survives only as an operator kill switch: it must still be gated on the datasource, match when missing, and an
   * explicit {@code false} must remove the route ({@code SelectedPreparationKillSwitchIT}).
   */
  @Test
  void theSelectedPreparationRouteIsBoundByDefault_withAnExplicitKillSwitch() {
    Class<?> controller = dev.kpssos.platform.app.preparation.SelectedPreparationController.class;
    var datasource = controller.getAnnotation(org.springframework.boot.autoconfigure.condition.ConditionalOnProperty.class);
    assertThat(datasource).isNotNull();
    assertThat(datasource.prefix()).isEqualTo("kpss.platform.preparation.datasource");
    assertThat(datasource.name()).containsExactly("jdbc-url");

    var flag = controller.getAnnotation(org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty.class);
    assertThat(flag).as("the selected route keeps an explicit operator kill switch").isNotNull();
    assertThat(flag.name()).containsExactly("kpss.platform.preparation.selected-route.enabled");
    assertThat(flag.value()).isEmpty();
    assertThat(flag.prefix()).isEmpty();
    assertThat(flag.havingValue()).isTrue();
    assertThat(flag.matchIfMissing()).as("missing flag = route bound (W3-OWN-4)").isTrue();
    assertThat(dev.kpssos.platform.app.preparation.SelectedPreparationController.ENABLED_PROPERTY)
        .isEqualTo("kpss.platform.preparation.selected-route.enabled");
  }

  /** The anti-weakening guard: the two accepted "no controller in Preparation" rules still exist, unedited in substance. */
  @Test
  void theAcceptedNoControllerRulesForPreparationAreStillPresent() throws IOException {
    Path moduleRoot = locate("platform-preparation/src/test/java/dev/kpssos/platform/preparation/PreparationArchTest.java");
    String module = Files.readString(moduleRoot);
    assertThat(module)
        .contains("static final ArchRule no_http_controller")
        .contains("org.springframework.web.bind.annotation.RestController.class")
        .contains("org.springframework.stereotype.Controller.class")
        .contains("no public authoritative Preparation route in W3-D");

    String app = Files.readString(locate("platform-app/src/test/java/dev/kpssos/platform/SpringFoundationBoundaryTest.java"));
    assertThat(app)
        .contains("static final ArchRule preparation_has_no_http_controller")
        .contains("W3-D has no public HTTP command route for Preparation")
        .contains("static final ArchRule preparation_stays_in_its_lane");
  }

  /** Source-level backstop: no main source of the application module names a create / select entry point. */
  @Test
  void noApplicationMainSourceMentionsACreateOrSelectEntryPoint() throws IOException {
    Path appMain = locate("platform-app/src/main/java");
    List<String> offenders;
    try (var files = Files.walk(appMain)) {
      offenders =
          files
              .filter(f -> f.toString().endsWith(".java"))
              .filter(
                  f -> {
                    try {
                      String text = Files.readString(f);
                      return text.contains("createPreparation") || text.contains("selectPreparation") || text.contains("createUserPreparation") || text.contains("applyBaselineBatch");
                    } catch (IOException e) {
                      throw new IllegalStateException(e);
                    }
                  })
              .map(Path::toString)
              .toList();
    }
    assertThat(offenders).isEmpty();
  }

  private static Path locate(String relative) {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      Path candidate = dir.resolve(relative);
      if (Files.exists(candidate)) return candidate;
      Path sibling = dir.resolve("services/spring-platform").resolve(relative);
      if (Files.exists(sibling)) return sibling;
      dir = dir.getParent();
    }
    throw new IllegalStateException("cannot locate " + relative + " from " + Path.of("").toAbsolutePath());
  }
}
