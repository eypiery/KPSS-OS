package dev.kpssos.platform.account.init;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Boundary rules for the W2-C initialization / backfill package. They keep Stage 3 LOCAL and
 * non-authoritative: no real Supabase admin client, no {@code service_role}, no cross-domain
 * DB access, no Stage-4 event consumer, no authoritative event producer, no HTTP command
 * authority, and a read-only reconciler.
 */
@AnalyzeClasses(
    packages = "dev.kpssos.platform.account.init",
    importOptions = ImportOption.DoNotIncludeTests.class)
class AccountInitializationArchTest {

  @ArchTest
  static final ArchRule depends_only_on_foundation_generated_contracts_and_itself =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account.init..")
          .should()
          .dependOnClassesThat(
              com.tngtech.archunit.base.DescribedPredicate.describe(
                  "a dev.kpssos type outside foundation / generated contracts / this package",
                  clazz -> {
                    String pkg = clazz.getPackageName();
                    return pkg.startsWith("dev.kpssos")
                        && !pkg.startsWith("dev.kpssos.platform.account.init")
                        && !pkg.startsWith("dev.kpssos.platform.foundation")
                        && !pkg.startsWith("dev.kpssos.contracts.generated");
                  }))
          .because(
              "the W2-C package uses the foundation + published contracts only — not a sibling"
                  + " context, the app, or even the rest of Account Lifecycle");

  @ArchTest
  static final ArchRule no_real_supabase_admin_or_service_role =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account.init..")
          .should()
          .dependOnClassesThat()
          .haveSimpleNameContaining("Supabase")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleNameContaining("ServiceRole")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleNameContaining("AdminClient")
          .because("W2-C ships the enumeration PORT only — no hosted-provider adapter, no service_role");

  @ArchTest
  static final ArchRule no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account.init..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("no HTTP command authority in W2-C (§M12.4 Stage 6+)");

  @ArchTest
  static final ArchRule no_event_backbone_or_outbox_coupling =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account.init..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("dev.kpssos.platform.foundation.outbox..")
          .because("no Stage-4 event consumer and no authoritative account event producer in W2-C");

  @ArchTest
  static final ArchRule the_reconciler_holds_no_standing_write_path =
      noClasses()
          .that()
          .haveSimpleName("AccountInitializationReconciler")
          .should()
          .dependOnClassesThat()
          .haveSimpleName("AccountStandingRepository")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("PostgresAccountStandingRepository")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("AccountInitializationStore")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("PostgresAccountInitializationStore")
          .because("reconciliation is read-only — it never transitions standing and never repairs (§M33)");
}
