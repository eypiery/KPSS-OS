package dev.kpssos.platform.planner;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Module-local boundary rules for the Planner context (§M28, WAVE8_EXECUTION_BRIEF §4 W8-A). The reactor-wide {@code
 * SpringFoundationBoundaryTest} in {@code platform-app} covers the cross-context ground across every module ({@code
 * planner_stays_in_its_lane}); this keeps the invariants enforced when {@code platform-planner} is built on its own.
 */
@AnalyzeClasses(packages = "dev.kpssos.platform.planner", importOptions = ImportOption.DoNotIncludeTests.class)
class PlannerArchTest {

  /**
   * The Planner depends only on the foundation, the generated neutral contracts, itself and libraries — never the app and
   * never a sibling context (in particular never Learning, T3): every cross-context input comes through its own ports,
   * implemented in the composition root.
   */
  @ArchTest
  static final ArchRule depends_on_no_sibling_context_and_not_on_the_app =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.planner..")
          .should()
          .dependOnClassesThat(
              DescribedPredicate.describe(
                  "a dev.kpssos type outside foundation / generated contracts / this context",
                  clazz -> {
                    String p = clazz.getPackageName();
                    return p.startsWith("dev.kpssos")
                        && !p.startsWith("dev.kpssos.platform.planner")
                        && !p.startsWith("dev.kpssos.platform.foundation")
                        && !p.startsWith("dev.kpssos.contracts.generated");
                  }))
          .because("a bounded context uses the foundation + published contracts only; sibling contexts are reached through ports (§M28, T3)");

  /** No HTTP controller — the Planner is non-authoritative in Wave 8 and exposes no route. */
  @ArchTest
  static final ArchRule no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.planner..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("W8-A: no HTTP route for the Planner");

  /** The context binds its OWN {@code ContextBoundDataSource}; never the generic {@code spring.datasource.*}. */
  @ArchTest
  static final ArchRule does_not_use_the_generic_spring_datasource =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.planner..")
          .should()
          .dependOnClassesThat()
          .haveNameMatching(".*DataSourceProperties")
          .orShould()
          .dependOnClassesThat()
          .haveNameMatching("org.springframework.boot.autoconfigure.jdbc\\..*")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("RuntimeDatabase")
          .because("the Planner uses its own bounded-context datasource, never the foundation runtime pool");

  /** No JPA / Hibernate — explicit SQL only, so auto-DDL is impossible. */
  @ArchTest
  static final ArchRule uses_no_orm =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.planner..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("jakarta.persistence..", "javax.persistence..", "org.hibernate..")
          .because("DDL is owned exclusively by the migration runner");

  /** Ports and stores are pure contracts (T3): no wall clock, no Spring, no JDBC in the port / store packages. */
  @ArchTest
  static final ArchRule ports_and_stores_carry_no_wall_clock_spring_or_jdbc =
      noClasses()
          .that()
          .resideInAnyPackage("dev.kpssos.platform.planner.port..", "dev.kpssos.platform.planner.store..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("org.springframework..", "java.sql..", "javax.sql..")
          .orShould()
          .callMethod(java.time.Instant.class, "now")
          .orShould()
          .callMethod(java.time.LocalDate.class, "now")
          .orShould()
          .callMethod(System.class, "currentTimeMillis")
          .because("T3: records are immutable and every time-dependent operation takes an explicit clock value");
}
