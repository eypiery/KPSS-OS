package dev.kpssos.platform.account.shadow;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Boundary rules for the W2-D registration shadow package. Stage 4 is SHADOW — observation
 * only: no authoritative event producer, no Supabase admin, no cross-domain DB access, no
 * HTTP command authority, no cutover authority, and a consumer that reads only its one event
 * type.
 */
@AnalyzeClasses(
    packages = "dev.kpssos.platform.account.shadow",
    importOptions = ImportOption.DoNotIncludeTests.class)
class AccountRegistrationShadowArchTest {

  @ArchTest
  static final ArchRule depends_only_on_foundation_generated_contracts_and_itself =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account.shadow..")
          .should()
          .dependOnClassesThat(
              com.tngtech.archunit.base.DescribedPredicate.describe(
                  "a dev.kpssos type outside foundation / generated contracts / this package",
                  clazz -> {
                    String pkg = clazz.getPackageName();
                    return pkg.startsWith("dev.kpssos")
                        && !pkg.startsWith("dev.kpssos.platform.account.shadow")
                        && !pkg.startsWith("dev.kpssos.platform.foundation")
                        && !pkg.startsWith("dev.kpssos.contracts.generated");
                  }))
          .because(
              "the W2-D package uses the foundation + published contracts only — not the app,"
                  + " not a sibling context, not even the rest of Account Lifecycle");

  /** A pure CONSUMER — it never depends on the produce-side outbox / relay. */
  @ArchTest
  static final ArchRule no_authoritative_event_producer_coupling =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account.shadow..")
          .should()
          .dependOnClassesThat()
          .haveSimpleName("OutboxStore")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("OutboxRelay")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("RelayRunner")
          .because("W2-D produces NO event — no authoritative account.status.changed producer, no feedback loop");

  @ArchTest
  static final ArchRule no_supabase_admin_or_service_role =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account.shadow..")
          .should()
          .dependOnClassesThat()
          .haveSimpleNameContaining("Supabase")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleNameContaining("ServiceRole")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleNameContaining("AdminClient")
          .because("Supabase Auth stays the identity authority; the shadow consumer never uses an admin / service_role path");

  @ArchTest
  static final ArchRule no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account.shadow..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("no HTTP command authority in W2-D (§M12.4 Stage 6+)");

  /** The shadow package must not reach into W2-C initialization internals. */
  @ArchTest
  static final ArchRule does_not_reach_into_w2c_initialization =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account.shadow..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("dev.kpssos.platform.account.init..")
          .because("W2-D reuses only the accepted W2-B primitive; W2-C backfill state is a separate concern");
}
