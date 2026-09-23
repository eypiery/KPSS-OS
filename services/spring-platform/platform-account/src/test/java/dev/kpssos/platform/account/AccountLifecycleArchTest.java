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

  /**
   * The local, empty-mechanism staff allow-list capability (V008,
   * {@code STAGE6_STAFF_IDENTITY_MECHANISM_LOCAL_IMPLEMENTATION_PREPARATION.md}) is a reusable
   * Account-Lifecycle-owned capability, correctly placed in the root package alongside {@code
   * AccountStandingRepository} — but it must carry no Spring stereotype of its own, exactly like
   * that sibling capability (beans are defined explicitly in {@code AccountLifecycleModule}, not
   * component-scanned).
   */
  @ArchTest
  static final ArchRule no_staff_allowlist_class_carries_a_spring_stereotype =
      noClasses()
          .that()
          .haveSimpleNameStartingWith("StaffAllowlist")
          .or()
          .haveSimpleNameStartingWith("PostgresStaffAllowlist")
          .should()
          .beAnnotatedWith(org.springframework.stereotype.Component.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Service.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Repository.class)
          .orShould()
          .beAnnotatedWith(org.springframework.context.annotation.Configuration.class)
          .because(
              "the staff allow-list capability remains composition-absent this round — no"
                  + " annotation may make it eligible for Spring component-scanning or auto-wiring");

  /**
   * {@code AccountLifecycleModule} is the production composition root (`@Import`-ed by
   * `PlatformApplication`). Proving it does not depend on the staff allow-list capability or its
   * runtime adapter is the strongest available guarantee that the new mechanism cannot become
   * production-authoritative merely by existing on the classpath this round.
   */
  @ArchTest
  static final ArchRule account_lifecycle_module_does_not_wire_the_staff_allowlist_capability =
      noClasses()
          .that()
          .haveSimpleName("AccountLifecycleModule")
          .should()
          .dependOnClassesThat()
          .haveSimpleNameStartingWith("StaffAllowlist")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleNameStartingWith("PostgresStaffAllowlist")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("PostgresStaffCohortPort")
          .because(
              "the staff allow-list capability and its runtime adapter remain composition-absent"
                  + " this round — no @Bean wiring into production composition"
                  + " (REAL_STAGE6_PRODUCTION_STAFF_CANARY / PRODUCTION_CUTOVER: NOT_AUTHORIZED)");
}
