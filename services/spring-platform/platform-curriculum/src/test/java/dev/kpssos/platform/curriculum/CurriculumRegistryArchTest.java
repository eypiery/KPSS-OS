package dev.kpssos.platform.curriculum;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Module-local boundary rules for the Curriculum Registry context (§M28). The reactor-wide
 * {@code SpringFoundationBoundaryTest} in {@code platform-app} covers the same ground across
 * every module; this keeps the invariants enforced when {@code platform-curriculum} is built or
 * tested on its own.
 */
@AnalyzeClasses(
    packages = "dev.kpssos.platform.curriculum",
    importOptions = com.tngtech.archunit.core.importer.ImportOption.DoNotIncludeTests.class)
class CurriculumRegistryArchTest {

  /** Curriculum Registry depends only on the foundation, the generated neutral contracts and itself. */
  @ArchTest
  static final ArchRule depends_only_on_foundation_and_generated_contracts =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.curriculum..")
          .should()
          .dependOnClassesThat(
              com.tngtech.archunit.base.DescribedPredicate.describe(
                  "a dev.kpssos type outside foundation / generated contracts / this context",
                  clazz -> {
                    String p = clazz.getPackageName();
                    return p.startsWith("dev.kpssos")
                        && !p.startsWith("dev.kpssos.platform.curriculum")
                        && !p.startsWith("dev.kpssos.platform.foundation")
                        && !p.startsWith("dev.kpssos.contracts.generated");
                  }))
          .because("a bounded context uses the foundation + published contracts only — never a sibling context or the app");

  /** No HTTP controller — W3-B is provisioning + local import/publish only, no command authority. */
  @ArchTest
  static final ArchRule no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.curriculum..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("no public authoritative curriculum command route in W3-B");

  /**
   * The Curriculum Registry context binds its OWN {@code ContextBoundDataSource} from its OWN
   * {@code kpss.platform.curriculum.*} configuration — it must not piggy-back on Spring Boot's
   * generic {@code spring.datasource.*} auto-configuration.
   */
  @ArchTest
  static final ArchRule does_not_use_the_generic_spring_datasource =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.curriculum..")
          .should()
          .dependOnClassesThat()
          .haveNameMatching(".*DataSourceProperties")
          .orShould()
          .dependOnClassesThat()
          .haveNameMatching("org.springframework.boot.autoconfigure.jdbc\\..*")
          .because(
              "Curriculum Registry uses its own bounded-context datasource config, never the"
                  + " generic spring.datasource");

  /**
   * NARROWED in W3-E (was: no class name may contain "Concept"). Curriculum Registry now owns the
   * Topic -> Concept MAPPING (§M13.3), so mapping types and the ID-only reference legitimately carry the
   * word; what stays forbidden is owning a CONCEPT. The rules are defined in {@link
   * CurriculumConceptOwnershipRules} and proven to still catch leaks by {@link ConceptOwnershipGuardTest}.
   */
  @ArchTest
  static final ArchRule no_concept_ownership = CurriculumConceptOwnershipRules.CONCEPT_NAMED_TYPES_ARE_ID_ONLY_REFERENCES_OR_MAPPING_TYPES;

  @ArchTest
  static final ArchRule no_concept_aggregate_repository_service_or_lifecycle = CurriculumConceptOwnershipRules.NO_CONCEPT_AGGREGATE_REPOSITORY_SERVICE_OR_LIFECYCLE;

  @ArchTest
  static final ArchRule no_knowledge_engine_dependency = CurriculumConceptOwnershipRules.NO_KNOWLEDGE_ENGINE_DEPENDENCY;

  /** No Exam Catalog persistence — ExamDefinition/ExamVersion/section-layout are W3-C's slice, not W3-B's. */
  @ArchTest
  static final ArchRule no_exam_catalog_ownership =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.curriculum..")
          .should()
          .haveSimpleNameStartingWith("ExamDefinition")
          .orShould()
          .haveSimpleNameStartingWith("ExamVersion")
          .because("Exam Catalog persistence is a LATER slice (W3-C) — W3-B does not implement it");
}
