package dev.kpssos.platform.preparation;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Module-local boundary rules for the Preparation context (§M28). The reactor-wide {@code
 * SpringFoundationBoundaryTest} in {@code platform-app} covers the same ground across every module;
 * this keeps the invariants enforced when {@code platform-preparation} is built or tested on its own.
 */
@AnalyzeClasses(packages = "dev.kpssos.platform.preparation", importOptions = ImportOption.DoNotIncludeTests.class)
class PreparationArchTest {

  /** Preparation depends only on the foundation, the generated neutral contracts and itself. */
  @ArchTest
  static final ArchRule depends_only_on_foundation_and_generated_contracts =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.preparation..")
          .should()
          .dependOnClassesThat(
              DescribedPredicate.describe(
                  "a dev.kpssos type outside foundation / generated contracts / this context",
                  clazz -> {
                    String p = clazz.getPackageName();
                    return p.startsWith("dev.kpssos")
                        && !p.startsWith("dev.kpssos.platform.preparation")
                        && !p.startsWith("dev.kpssos.platform.foundation")
                        && !p.startsWith("dev.kpssos.contracts.generated");
                  }))
          .because(
              "a bounded context uses the foundation + published contracts only — never a sibling"
                  + " context (Account Lifecycle, Curriculum Registry, Exam Catalog included) or the app");

  /** No HTTP controller — W3-D is local implementation only, no production route or BFF cutover. */
  @ArchTest
  static final ArchRule no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.preparation..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("no public authoritative Preparation route in W3-D");

  /** Preparation binds its OWN {@code ContextBoundDataSource}; never the generic {@code spring.datasource.*}. */
  @ArchTest
  static final ArchRule does_not_use_the_generic_spring_datasource =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.preparation..")
          .should()
          .dependOnClassesThat()
          .haveNameMatching(".*DataSourceProperties")
          .orShould()
          .dependOnClassesThat()
          .haveNameMatching("org.springframework.boot.autoconfigure.jdbc\\..*")
          .because("Preparation uses its own bounded-context datasource config, never the generic spring.datasource");

  /**
   * No provider connection of any kind: no HTTP client, so no Supabase call, no {@code auth.users}
   * enumeration and no production learner enumeration can exist in this module.
   */
  @ArchTest
  static final ArchRule has_no_outbound_http_client =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.preparation..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("java.net.http..", "org.springframework.web.client..", "org.springframework.web.reactive.function.client..")
          .because("W3-D is local: the learner source is a port, never a provider connection");

  /**
   * Learning owns learner state (MIGRATION_ROADMAP §M18.3 / M19 / M20 — a later wave). W3-D owns
   * the Preparation identity / mapping / pointer seam only, and must not model any of it.
   */
  @ArchTest
  static final ArchRule owns_no_learning_state =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.preparation..")
          .should()
          .haveSimpleNameContaining("Learning")
          .orShould()
          .haveSimpleNameContaining("StudySession")
          .orShould()
          .haveSimpleNameContaining("SrReview")
          .orShould()
          .haveSimpleNameContaining("SrItem")
          .orShould()
          .haveSimpleNameContaining("WrongAnswer")
          .orShould()
          .haveSimpleNameContaining("TopicProgress")
          .orShould()
          .haveSimpleNameContaining("PreparationProgress")
          .orShould()
          .haveSimpleNameContaining("GlobalLearner")
          .orShould()
          .haveSimpleNameContaining("GlobalSr")
          .because("Learning owns learner state; W3-D migrates and models none of it");

  /** No Topic / Concept ownership (Curriculum Registry / Knowledge Engine) and no other context's aggregates. */
  @ArchTest
  static final ArchRule owns_no_topic_concept_or_sibling_context_aggregate =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.preparation..")
          .should()
          .haveSimpleNameContaining("Topic")
          .orShould()
          .haveSimpleNameContaining("Concept")
          .orShould()
          .haveSimpleNameContaining("Curriculum")
          .orShould()
          .haveSimpleNameContaining("ExamDefinition")
          .orShould()
          .haveSimpleNameContaining("AccountStanding")
          .because("Preparation pins versions by ID only and models no other context's aggregate");

  /** Supabase Auth stays the identity authority: Preparation must not model an identity or a credential. */
  @ArchTest
  static final ArchRule creates_no_identity_model =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.preparation..")
          .should()
          .haveSimpleNameContaining("Supabase")
          .orShould()
          .haveSimpleNameContaining("AuthUser")
          .orShould()
          .haveSimpleNameContaining("Credential")
          .orShould()
          .haveSimpleNameContaining("Email")
          .because("Supabase Auth remains the external identity authority; user_id is the JWT sub");
}
