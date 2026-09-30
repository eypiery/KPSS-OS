package dev.kpssos.platform.examcatalog;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Module-local boundary rules for the Exam Catalog context (§M28). The reactor-wide {@code
 * SpringFoundationBoundaryTest} in {@code platform-app} covers the same ground across every
 * module; this keeps the invariants enforced when {@code platform-exam-catalog} is built or
 * tested on its own.
 */
@AnalyzeClasses(
    packages = "dev.kpssos.platform.examcatalog",
    importOptions = com.tngtech.archunit.core.importer.ImportOption.DoNotIncludeTests.class)
class ExamCatalogArchTest {

  /** Exam Catalog depends only on the foundation, the generated neutral contracts and itself. */
  @ArchTest
  static final ArchRule depends_only_on_foundation_and_generated_contracts =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.examcatalog..")
          .should()
          .dependOnClassesThat(
              com.tngtech.archunit.base.DescribedPredicate.describe(
                  "a dev.kpssos type outside foundation / generated contracts / this context",
                  clazz -> {
                    String p = clazz.getPackageName();
                    return p.startsWith("dev.kpssos")
                        && !p.startsWith("dev.kpssos.platform.examcatalog")
                        && !p.startsWith("dev.kpssos.platform.foundation")
                        && !p.startsWith("dev.kpssos.contracts.generated");
                  }))
          .because(
              "a bounded context uses the foundation + published contracts only — never a"
                  + " sibling context (Curriculum Registry included) or the app");

  /** No HTTP controller — W3-C is provisioning + local import/publish only, no command authority. */
  @ArchTest
  static final ArchRule no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.examcatalog..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("no public authoritative exam command route in W3-C");

  /**
   * The Exam Catalog context binds its OWN {@code ContextBoundDataSource} from its OWN {@code
   * kpss.platform.examcatalog.*} configuration — it must not piggy-back on Spring Boot's generic
   * {@code spring.datasource.*} auto-configuration.
   */
  @ArchTest
  static final ArchRule does_not_use_the_generic_spring_datasource =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.examcatalog..")
          .should()
          .dependOnClassesThat()
          .haveNameMatching(".*DataSourceProperties")
          .orShould()
          .dependOnClassesThat()
          .haveNameMatching("org.springframework.boot.autoconfigure.jdbc\\..*")
          .because("Exam Catalog uses its own bounded-context datasource config, never the generic spring.datasource");

  /** No Topic persistence — Curriculum Registry owns Topic (§M13.1). */
  @ArchTest
  static final ArchRule no_topic_ownership =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.examcatalog..")
          .should()
          .haveSimpleNameContaining("Topic")
          .because("Curriculum Registry owns Topic — W3-C creates no Topic persistence");

  /** No Concept entity, no conceptId, no Topic<->Concept mapping logic. */
  @ArchTest
  static final ArchRule no_concept_ownership =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.examcatalog..")
          .should()
          .haveSimpleNameContaining("Concept")
          .because("Concept identity remains Knowledge Engine's (Wave 5) to define — W3-C creates no Concept type");

  /** No Preparation persistence — that is W3-D's slice. */
  @ArchTest
  static final ArchRule no_preparation_ownership =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.examcatalog..")
          .should()
          .haveSimpleNameStartingWith("Preparation")
          .because("Preparation persistence is a LATER slice (W3-D) — W3-C does not implement it");
}
