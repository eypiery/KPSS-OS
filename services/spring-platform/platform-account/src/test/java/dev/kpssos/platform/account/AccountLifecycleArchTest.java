package dev.kpssos.platform.account;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Module-local boundary rules for the Account Lifecycle context (§M28). The reactor-wide
 * {@code SpringFoundationBoundaryTest} in {@code platform-app} covers the same ground across
 * every module; this keeps the invariants enforced when {@code platform-account} is built or
 * tested on its own.
 */
@AnalyzeClasses(
    packages = "dev.kpssos.platform.account",
    importOptions = com.tngtech.archunit.core.importer.ImportOption.DoNotIncludeTests.class)
class AccountLifecycleArchTest {

  /** Account Lifecycle depends only on the foundation, the generated neutral contracts and itself. */
  @ArchTest
  static final ArchRule depends_only_on_foundation_and_generated_contracts =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account..")
          .should()
          .dependOnClassesThat(
              com.tngtech.archunit.base.DescribedPredicate.describe(
                  "a dev.kpssos type outside foundation / generated contracts / this context",
                  clazz -> {
                    String p = clazz.getPackageName();
                    return p.startsWith("dev.kpssos")
                        && !p.startsWith("dev.kpssos.platform.account")
                        && !p.startsWith("dev.kpssos.platform.foundation")
                        && !p.startsWith("dev.kpssos.contracts.generated");
                  }))
          .because("a bounded context uses the foundation + published contracts only — never a sibling context or the app");

  /** No HTTP controller — W2-B is provisioning only, no account command authority. */
  @ArchTest
  static final ArchRule no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("no public authoritative account command route in W2-B");

  /** No Supabase admin / service-role coupling. */
  @ArchTest
  static final ArchRule no_service_role_or_admin_client =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account..")
          .should()
          .dependOnClassesThat()
          .haveSimpleNameContaining("ServiceRole")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleNameContaining("AdminClient")
          .because("Supabase Auth stays the identity authority; no admin / service_role path (§FTA7 / §SEC42)");

  /**
   * The Account Lifecycle context binds its OWN {@code ContextBoundDataSource} from its OWN
   * {@code kpss.platform.account.*} configuration — it must not piggy-back on Spring Boot's
   * generic {@code spring.datasource.*} auto-configuration (Wave 2 W2-B —
   * W2_B_JDBC_IDENTITY_PRECEDENCE_CONFLICT / generic-datasource precedence).
   */
  @ArchTest
  static final ArchRule does_not_use_the_generic_spring_datasource =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account..")
          .should()
          .dependOnClassesThat()
          .haveNameMatching(".*DataSourceProperties")
          .orShould()
          .dependOnClassesThat()
          .haveNameMatching("org.springframework.boot.autoconfigure.jdbc\\..*")
          .because("Account Lifecycle uses its own bounded-context datasource config, never the generic spring.datasource");
}
