package dev.kpssos.platform.learning;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Module-local boundary rules for the Learning context (§M28, WAVE7_EXECUTION_BRIEF §4 W7-A). The reactor-wide {@code
 * SpringFoundationBoundaryTest} in {@code platform-app} covers the cross-context ground across every module ({@code
 * learning_stays_in_its_lane}); this keeps the invariants enforced when {@code platform-learning} is built on its own.
 */
@AnalyzeClasses(packages = "dev.kpssos.platform.learning", importOptions = ImportOption.DoNotIncludeTests.class)
class LearningArchTest {

  /**
   * Learning depends only on the foundation, the generated neutral contracts, itself and libraries — never the app and
   * never a sibling context: every cross-context input comes through its own ports, implemented in the composition root.
   */
  @ArchTest
  static final ArchRule depends_on_no_sibling_context_and_not_on_the_app =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.learning..")
          .should()
          .dependOnClassesThat(
              DescribedPredicate.describe(
                  "a dev.kpssos type outside foundation / generated contracts / this context",
                  clazz -> {
                    String p = clazz.getPackageName();
                    return p.startsWith("dev.kpssos")
                        && !p.startsWith("dev.kpssos.platform.learning")
                        && !p.startsWith("dev.kpssos.platform.foundation")
                        && !p.startsWith("dev.kpssos.contracts.generated");
                  }))
          .because("a bounded context uses the foundation + published contracts only; sibling contexts are reached through ports (§M28, T3)");

  /** No HTTP controller — Learning is non-authoritative in Wave 7 and exposes no route. */
  @ArchTest
  static final ArchRule no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.learning..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("W7-A: no HTTP route for Learning");

  /** The context binds its OWN {@code ContextBoundDataSource}; never the generic {@code spring.datasource.*}. */
  @ArchTest
  static final ArchRule does_not_use_the_generic_spring_datasource =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.learning..")
          .should()
          .dependOnClassesThat()
          .haveNameMatching(".*DataSourceProperties")
          .orShould()
          .dependOnClassesThat()
          .haveNameMatching("org.springframework.boot.autoconfigure.jdbc\\..*")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("RuntimeDatabase")
          .because("Learning uses its own bounded-context datasource, never the foundation runtime pool");

  /** No JPA / Hibernate — explicit SQL only, so auto-DDL is impossible. */
  @ArchTest
  static final ArchRule uses_no_orm =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.learning..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("jakarta.persistence..", "javax.persistence..", "org.hibernate..")
          .because("DDL is owned exclusively by the migration runner");
}
