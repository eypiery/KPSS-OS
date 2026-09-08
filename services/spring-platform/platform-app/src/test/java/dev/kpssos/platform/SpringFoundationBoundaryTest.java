package dev.kpssos.platform;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Machine-enforced Wave-1 Spring foundation boundaries (§M9.6 "SPRING BOUNDARY ENFORCEMENT").
 * Comments are not the enforcement — these rules are.
 */
@AnalyzeClasses(packages = "dev.kpssos.platform", importOptions = com.tngtech.archunit.core.importer.ImportOption.DoNotIncludeTests.class)
class SpringFoundationBoundaryTest {

  private static final DescribedPredicate<JavaClass> OWN_OR_GENERATED_CONTRACTS =
      DescribedPredicate.describe(
          "dev.kpssos.platform.. or the generated neutral contracts",
          clazz ->
              clazz.getPackageName().startsWith("dev.kpssos.platform")
                  || clazz.getPackageName().startsWith("dev.kpssos.contracts.generated"));

  /** No Spring business context exists yet — only the two foundation modules. */
  @ArchTest
  static final ArchRule no_business_context_package =
      noClasses()
          .should()
          .resideInAnyPackage(
              "..platform.account..",
              "..platform.preparation..",
              "..platform.examcatalog..",
              "..platform.catalog..",
              "..platform.curriculum..",
              "..platform.knowledgeengine..",
              "..platform.knowledge..",
              "..platform.questionbank..",
              "..platform.learning..",
              "..platform.planner..",
              "..platform.assessment..")
          .because("M9.6 is PLATFORM FOUNDATION ONLY — Wave 2 starts after M9.6 closes");

  /** The ONLY cross-package dev.kpssos dependency is the generated neutral contracts (M9.1). */
  @ArchTest
  static final ArchRule only_neutral_contracts_are_consumed_from_outside =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform..")
          .should()
          .dependOnClassesThat(
              DescribedPredicate.describe(
                  "a dev.kpssos type that is neither platform code nor a generated contract",
                  clazz ->
                      clazz.getPackageName().startsWith("dev.kpssos")
                          && !OWN_OR_GENERATED_CONTRACTS.test(clazz)))
          .because("the foundation must not import Node source; contracts are consumed only as generated Java");

  /** The technical foundation must not depend on the application module (cheap extraction path). */
  @ArchTest
  static final ArchRule foundation_does_not_depend_on_app =
      noClasses()
          .that()
          .resideInAPackage("..platform.foundation..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("..platform.app..")
          .because("a future bounded context must be extractable without untangling the app");

  /** No cross-context / any-schema data-access shortcut helper. */
  @ArchTest
  static final ArchRule no_cross_schema_query_helper =
      noClasses()
          .should()
          .haveSimpleNameContaining("AnySchema")
          .orShould()
          .haveSimpleNameContaining("CrossSchema")
          .orShould()
          .haveSimpleNameContaining("MultiSchema")
          .because("ownership must be explicit — no queryAnySchema(...) style helper (§M28)");

  /** Exactly one Spring Boot application — this is one modular monolith, not nine services. */
  @ArchTest
  static final ArchRule single_spring_boot_application =
      classes()
          .that()
          .areAnnotatedWith(org.springframework.boot.autoconfigure.SpringBootApplication.class)
          .should()
          .haveFullyQualifiedName("dev.kpssos.platform.app.PlatformApplication")
          .because("one modular-monolith landing zone (§M28)");

  /** Foundation code must not name a Supabase service_role / admin credential. */
  @ArchTest
  static final ArchRule no_service_role_reference =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform..")
          .should()
          .dependOnClassesThat()
          .haveSimpleNameContaining("ServiceRole")
          .because("no Supabase service_role / runtime admin credential in the Spring runtime");
}
