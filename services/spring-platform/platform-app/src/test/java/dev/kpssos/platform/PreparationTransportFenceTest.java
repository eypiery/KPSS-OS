package dev.kpssos.platform;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * W4-C — the Preparation transports live in the APPLICATION module and nowhere else: the migrated-baseline route and
 * (Wave 3 gap S3) the selected-Preparation route are the ONLY two, both GET-only reads. These rules complement {@code PreparationArchTest} / {@code SpringFoundationBoundaryTest} (which stay
 * byte-for-byte as accepted: the Preparation domain module has NO controller) and protect the temporary compatibility
 * assumption that no runtime path can create or select a Preparation.
 */
@AnalyzeClasses(packages = "dev.kpssos.platform", importOptions = ImportOption.DoNotIncludeTests.class)
class PreparationTransportFenceTest {

  /** The Preparation context stays transport-free: no controller of any kind inside it. */
  @ArchTest
  static final ArchRule the_preparation_domain_module_is_still_transport_free =
      noClasses()
          .that()
          .resideInAPackage("..platform.preparation..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .orShould()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RequestMapping.class)
          .because("W4-C binds ONE read route, in platform-app — the domain module never gains a controller");

  /**
   * The adapters may use exactly two Preparation types: the two read-only owner queries — the W4-C migrated-baseline
   * query and (Wave 3 gap S3) the W3-F selected-Preparation query. Nothing else of the Preparation module (no service,
   * repository, compatibility adapter, resolver or migration) is reachable from the transport package.
   */
  @ArchTest
  static final ArchRule the_adapter_depends_on_the_preparation_module_only_through_the_owner_query =
      classes()
          .that()
          .resideInAPackage("..platform.app.preparation..")
          .should()
          .onlyDependOnClassesThat(
              com.tngtech.archunit.base.DescribedPredicate.describe(
                  "not a Preparation type other than the two read-only owner queries",
                  (JavaClass c) ->
                      !c.getPackageName().startsWith("dev.kpssos.platform.preparation")
                          || c.getSimpleName().equals("MigratedBaselinePreparationQuery")
                          || c.getSimpleName().equals("SelectedPreparationQuery")))
          .because("no create, select, list, repository or compatibility-adapter machinery may be reachable from the transport");

  /**
   * Nothing in the application module can create a Preparation or MOVE the selected pointer. Unchanged in substance
   * since W4-C; two narrow, separately fenced exceptions exist (Wave 3 gaps S1 / S3), each pinned below:
   * {@code SelectedPreparationQuery} (a READ of the pointer) only from the one selected-Preparation controller, and
   * {@code BaselineMigrationService} only from the non-HTTP local bootstrap package.
   */
  @ArchTest
  static final ArchRule the_application_module_cannot_create_or_select_a_preparation =
      noClasses()
          .that()
          .resideInAPackage("..platform.app..")
          .should()
          .dependOnClassesThat()
          .haveSimpleNameStartingWith("PreparationService")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("PreparationRepository")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("SelectedPreparationResolver")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("PreparationCompatibilityAdapter")
          .because("no runtime path may create a Preparation, move the selected pointer or run the baseline migration over HTTP");

  /** The read of the selected pointer is reachable from exactly ONE class: its GET-only internal controller. */
  @ArchTest
  static final ArchRule only_the_selected_controller_reads_the_selected_pointer =
      noClasses()
          .that()
          .resideInAPackage("..platform.app..")
          .and()
          .doNotHaveSimpleName("SelectedPreparationController")
          .should()
          .dependOnClassesThat()
          .haveSimpleName("SelectedPreparationQuery")
          .because("the selected pointer is read over exactly one fenced, delegated-user route (Wave 3 gap S3)");

  /** The baseline migration is reachable only from the local bootstrap package — never from a web class. */
  @ArchTest
  static final ArchRule only_the_local_bootstrap_package_runs_the_baseline_migration =
      noClasses()
          .that()
          .resideInAPackage("..platform.app..")
          .and()
          .resideOutsideOfPackage("..platform.app.bootstrap..")
          .should()
          .dependOnClassesThat()
          .haveSimpleName("BaselineMigrationService")
          .because("the baseline migration runs only from the production-fenced local bootstrap (Wave 3 gap S1)");

  /** The local bootstrap package has no HTTP surface, and no web class can reach it. */
  @ArchTest
  static final ArchRule the_local_bootstrap_has_no_http_surface =
      noClasses()
          .that()
          .resideInAPackage("..platform.app.bootstrap..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .orShould()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RequestMapping.class)
          .orShould()
          .dependOnClassesThat()
          .resideInAnyPackage("org.springframework.web.bind..", "jakarta.servlet..")
          .because("the bootstrap is a local command, never a route");

  @ArchTest
  static final ArchRule no_web_class_depends_on_the_local_bootstrap =
      noClasses()
          .that()
          .resideInAnyPackage("..platform.app.preparation..", "..platform.app.account..", "..platform.app.probe..", "..platform.foundation..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("..platform.app.bootstrap..")
          .because("no HTTP path can trigger the local bootstrap");
}
