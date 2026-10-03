package dev.kpssos.platform;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * W4-C — the migrated-baseline transport lives in the APPLICATION module and nowhere else, and it is the ONLY Preparation
 * transport. These rules complement {@code PreparationArchTest} / {@code SpringFoundationBoundaryTest} (which stay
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

  /** The adapter may use exactly one Preparation type: the read-only owner query. */
  @ArchTest
  static final ArchRule the_adapter_depends_on_the_preparation_module_only_through_the_owner_query =
      classes()
          .that()
          .resideInAPackage("..platform.app.preparation..")
          .should()
          .onlyDependOnClassesThat(
              com.tngtech.archunit.base.DescribedPredicate.describe(
                  "not a Preparation type other than MigratedBaselinePreparationQuery",
                  (JavaClass c) ->
                      !c.getPackageName().startsWith("dev.kpssos.platform.preparation")
                          || c.getSimpleName().equals("MigratedBaselinePreparationQuery")))
          .because("no create, select, list, repository or compatibility-adapter machinery may be reachable from the transport");

  /** Nothing in the application module can create or select a Preparation. */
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
          .haveSimpleName("SelectedPreparationQuery")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("SelectedPreparationResolver")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("PreparationCompatibilityAdapter")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("BaselineMigrationService")
          .because("no runtime path may create a Preparation, move the selected pointer or run the baseline migration over HTTP");
}
