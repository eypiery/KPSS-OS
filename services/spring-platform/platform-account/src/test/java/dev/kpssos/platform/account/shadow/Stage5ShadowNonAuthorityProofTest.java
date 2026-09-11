package dev.kpssos.platform.account.shadow;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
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
 * Unit — W2-E / Stage 5 LOCAL VALIDATION: SHADOW NON-AUTHORITY proof (MIGRATION_ROADMAP.md
 * §M12.4 Stage 5 sits strictly between Stage 4 "Shadow" and Stage 6 "Canary" — its own table
 * row carries NO Writes / Reads / Shadow? / Backfill? marks: Stage 5 changes no runtime
 * behavior at all). This never turns the shadow consumer into an authoritative production
 * path: no Spring stereotype makes it eligible for auto-wiring, and the actual application
 * composition module never references it.
 *
 * <p>Complements the accepted {@code AccountRegistrationShadowArchTest} (no HTTP controller,
 * no authoritative producer coupling, no Supabase admin) with the two facts Stage 5 exists to
 * re-certify: (a) nothing in the package can become a live Spring bean by annotation alone,
 * and (b) the actual runnable application module ({@code platform-app}) does not import a
 * single class from this package — the shadow consumer is source-present but composition-
 * absent, exactly as W2-D left it. Zero production-code changes.
 */
@AnalyzeClasses(
    packages = "dev.kpssos.platform.account.shadow",
    importOptions = ImportOption.DoNotIncludeTests.class)
class Stage5ShadowNonAuthorityProofTest {

  @ArchTest
  static final ArchRule no_class_carries_a_spring_stereotype_that_would_make_it_auto_wired =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account.shadow..")
          .should()
          .beAnnotatedWith(org.springframework.stereotype.Component.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Service.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Repository.class)
          .orShould()
          .beAnnotatedWith(org.springframework.context.annotation.Configuration.class)
          .because(
              "Stage 5 changes no runtime behavior (roadmap §M12.4 row 5: Writes/Reads/Shadow?/Backfill? all "
                  + "unmarked) — the shadow consumer stays source-present, composition-absent; no annotation "
                  + "here may make it eligible for Spring component-scanning / auto-wiring");

  /**
   * The actual runnable application module never imports a single class from this package —
   * the strongest possible non-authority proof: it isn't merely un-annotated, the composition
   * root cannot reach it at all.
   */
  @Test
  void theRunnableApplicationModuleNeverReferencesTheShadowPackage() throws IOException {
    Path here = Path.of("").toAbsolutePath();
    Path appMain = null;
    for (Path candidate :
        List.of(
            here.resolve("../platform-app/src/main"),
            here.resolve("platform-app/src/main"))) {
      if (Files.isDirectory(candidate)) {
        appMain = candidate;
        break;
      }
    }
    assertThat(appMain).as("located the platform-app src/main tree").isNotNull();

    List<String> hits = new ArrayList<>();
    int scanned = 0;
    try (Stream<Path> files = Files.walk(appMain)) {
      for (Path file : (Iterable<Path>) files.filter(f -> f.toString().endsWith(".java"))::iterator) {
        scanned++;
        String content = Files.readString(file);
        if (content.contains("dev.kpssos.platform.account.shadow")
            || content.contains("RegistrationShadowConsumer")
            || content.contains("RegistrationShadowRuntimeGuard")
            || content.contains("PostgresAccountRegistrationShadowStore")) {
          hits.add(file.getFileName().toString());
        }
      }
    }
    assertThat(scanned).as("the application module has source files to scan").isGreaterThan(0);
    assertThat(hits).as("platform-app must not reference any W2-D shadow-package type").isEmpty();
  }
}
