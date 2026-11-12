package dev.kpssos.platform.account;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Boundaries for the Wave 2 DEV_READY gap-closure capabilities (S1 event relay, S2 deletion
 * request, S3 lazy initialization, S4 reconciliation runner). All four are LOCAL and
 * COMPOSITION-ABSENT: none may become a Spring bean, a route, a scheduled job or a startup runner
 * merely by existing on the classpath, and the production composition root does not wire them.
 */
@AnalyzeClasses(packages = "dev.kpssos.platform.account", importOptions = ImportOption.DoNotIncludeTests.class)
class AccountLifecycleGapClosureArchTest {

  private static final String[] GAP_PACKAGES = {
    "dev.kpssos.platform.account.events..",
    "dev.kpssos.platform.account.deletion..",
    "dev.kpssos.platform.account.lazy..",
    // W2-OWN-1 / W2-OWN-2 (decided 2026-11-11): the restriction capability is held to the same rules
    "dev.kpssos.platform.account.restriction.."
  };

  @ArchTest
  static final ArchRule gap_capabilities_carry_no_spring_stereotype_route_or_scheduler =
      noClasses()
          .that()
          .resideInAnyPackage(GAP_PACKAGES)
          .or()
          .haveSimpleName("AccountReconciliationRunner")
          .should()
          .beAnnotatedWith(org.springframework.stereotype.Component.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Service.class)
          .orShould()
          .beAnnotatedWith(org.springframework.context.annotation.Configuration.class)
          .orShould()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .orShould()
          .implement(org.springframework.boot.ApplicationRunner.class)
          .orShould()
          .implement(org.springframework.boot.CommandLineRunner.class)
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("Scheduled")
          .because("the S1-S4 capabilities stay composition-absent: Account Lifecycle remains LEGACY_AUTHORITY");

  @ArchTest
  static final ArchRule the_production_module_does_not_wire_the_gap_capabilities =
      noClasses()
          .that()
          .haveSimpleName("AccountLifecycleModule")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(GAP_PACKAGES)
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("AccountReconciliationRunner")
          .because("no relay, deletion command, lazy initializer or reconciliation runner is part of production composition");

  @ArchTest
  static final ArchRule the_reconciliation_runner_holds_no_write_path =
      noClasses()
          .that()
          .haveSimpleName("AccountReconciliationRunner")
          .should()
          .dependOnClassesThat()
          .haveSimpleName("AccountStandingRepository")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("AccountInitializationStore")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("AccountInitializationRunner")
          .orShould()
          .dependOnClassesThat()
          .resideInAnyPackage("org.springframework.jdbc..", "java.sql..", "javax.sql..")
          .because("continuous reconciliation detects and signals divergence — it never repairs (§M12.5 / §M33)");

  @ArchTest
  static final ArchRule the_gap_capabilities_do_not_reach_into_staged_machinery =
      noClasses()
          .that()
          .resideInAnyPackage(GAP_PACKAGES)
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("dev.kpssos.platform.account.stage6..", "dev.kpssos.platform.account.shadow..", "dev.kpssos.platform.account.init..")
          .because("each gap capability builds on the accepted W2-B port / V013 primitives only");

  @ArchTest
  static final ArchRule the_lazy_initializer_has_no_provider_coupling =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.account.lazy..")
          .should()
          .dependOnClassesThat()
          .haveSimpleNameContaining("Supabase")
          .orShould()
          .dependOnClassesThat()
          .resideInAnyPackage("java.net.http..", "org.springframework.web.client..")
          .because("identity confirmation is a provider-neutral port; the real adapter is an EXTERNAL gate");
}
