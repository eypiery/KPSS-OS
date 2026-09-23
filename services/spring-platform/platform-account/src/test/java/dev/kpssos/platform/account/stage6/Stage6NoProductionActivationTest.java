package dev.kpssos.platform.account.stage6;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noMethods;
import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * Unit — Stage-6 local prep: the NO-PRODUCTION-ACTIVATION proof (Stage-6 planning report §19
 * "must remain absent"). This is the single most important test file in this round: it proves
 * there is NO code path — annotation-based, composition-based, or scheduler-based — that could
 * make the Stage-6 surfaces authoritative for any real user in the current production
 * composition. Complements {@code Stage5ShadowNonAuthorityProofTest} and re-verifies, as part
 * of the SAME proof, that the accepted W2-D shadow path is still exactly as composition-absent
 * as it was before this round (unchanged, zero shadow-package edits).
 */
@AnalyzeClasses(
    packages = "dev.kpssos.platform.account.stage6",
    importOptions = ImportOption.DoNotIncludeTests.class)
class Stage6NoProductionActivationTest {

  @ArchTest
  static final ArchRule no_class_carries_a_spring_stereotype_or_web_annotation =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account.stage6..")
          .should()
          .beAnnotatedWith(org.springframework.stereotype.Component.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Service.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Repository.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .orShould()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.context.annotation.Configuration.class)
          .because(
              "Stage 6 real execution is NOT authorized (EXTERNAL_CERTIFIED = NO/DEFERRED) — no "
                  + "annotation here may make a Stage-6 class eligible for Spring component-scanning, "
                  + "auto-wiring, or HTTP exposure");

  @ArchTest
  static final ArchRule no_class_is_an_application_entrypoint_runner =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account.stage6..")
          .should()
          .implement(org.springframework.boot.ApplicationRunner.class)
          .orShould()
          .implement(org.springframework.boot.CommandLineRunner.class)
          .because("no Stage-6 class may run automatically at application startup");

  @ArchTest
  static final ArchRule no_method_is_scheduled =
      noMethods()
          .that()
          .areDeclaredInClassesThat()
          .resideInAPackage("dev.kpssos.platform.account.stage6..")
          .should()
          .beAnnotatedWith(org.springframework.scheduling.annotation.Scheduled.class)
          .because("no Stage-6 behavior may run on a schedule — every entry point is caller-driven only");

  /**
   * The strongest possible non-activation proof: scans the ENTIRE runnable application module
   * ({@code platform-app/src/main}) AND the Account Lifecycle composition root's own main tree
   * ({@code platform-account/src/main}, excluding the {@code stage6} package itself) for any
   * textual reference to a Stage-6 type, the {@code STAFF_CANARY} token, or (re-verification)
   * any accepted W2-D shadow-package type — proving both that Stage-6 is unreachable from the
   * composition root and that this round left the shadow path's own non-authority unchanged.
   */
  @Test
  void noProductionModuleReferencesStage6OrLosesTheShadowPathsNonAuthority() throws IOException {
    List<Path> roots = new ArrayList<>();
    for (Path candidate :
        List.of(Path.of("").toAbsolutePath().resolve("../platform-app/src/main"), Path.of("platform-app/src/main"))) {
      if (Files.isDirectory(candidate)) {
        roots.add(candidate);
        break;
      }
    }
    for (Path candidate :
        List.of(Path.of("").toAbsolutePath().resolve("src/main"), Path.of("platform-account/src/main"))) {
      if (Files.isDirectory(candidate)) {
        roots.add(candidate);
        break;
      }
    }
    assertThat(roots).as("located both the platform-app and platform-account src/main trees").hasSize(2);

    List<String> forbiddenTokens =
        List.of(
            "dev.kpssos.platform.account.stage6",
            "StaffCohortPort",
            "PostgresStaffCohortPort",
            "CanaryRoutingPolicy",
            "Stage6AccountCommandService",
            "Stage6CanaryTelemetry",
            "STAFF_CANARY",
            // re-verification: the accepted W2-D shadow path must remain exactly as unreachable
            // as Stage5ShadowNonAuthorityProofTest already proved before this round began.
            "dev.kpssos.platform.account.shadow",
            "RegistrationShadowConsumer",
            "RegistrationShadowRuntimeGuard",
            "PostgresAccountRegistrationShadowStore");

    List<String> hits = new ArrayList<>();
    int scanned = 0;
    for (Path root : roots) {
      try (Stream<Path> files = Files.walk(root)) {
        for (Path file :
            (Iterable<Path>)
                files
                    .filter(f -> f.toString().endsWith(".java"))
                    // exclude the Stage-6 package's OWN files (a class's own package
                    // declaration / self-referencing javadoc is not a production activation)
                    // and the accepted W2-D shadow package's OWN files (same reason) — both are
                    // real source under platform-account/src/main that this scan also walks.
                    .filter(Stage6NoProductionActivationTest::isNotASelfReference)
                    ::iterator) {
          scanned++;
          String content = Files.readString(file);
          for (String token : forbiddenTokens) {
            if (content.contains(token)) {
              hits.add(file.getFileName() + " :: " + token);
            }
          }
        }
      }
    }
    assertThat(scanned).as("the production modules have source files to scan").isGreaterThan(0);
    assertThat(hits).as("no production file may reference a Stage-6 type or lose shadow non-authority").isEmpty();
  }

  private static boolean isNotASelfReference(Path file) {
    String normalized = file.toString().replace('\\', '/');
    return !normalized.contains("/account/stage6/") && !normalized.contains("/account/shadow/");
  }
}
