package dev.kpssos.platform.knowledgeengine;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Module-local boundary rules for the Knowledge Engine context (§M28). The reactor-wide {@code
 * SpringFoundationBoundaryTest} in {@code platform-app} covers the same ground across every module;
 * this keeps the invariants enforced when {@code platform-knowledge-engine} is built on its own.
 */
@AnalyzeClasses(packages = "dev.kpssos.platform.knowledgeengine", importOptions = ImportOption.DoNotIncludeTests.class)
class KnowledgeEngineArchTest {

  /** The Knowledge Engine depends only on the foundation, the generated neutral contracts and itself. */
  @ArchTest
  static final ArchRule depends_only_on_foundation_and_generated_contracts =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.knowledgeengine..")
          .should()
          .dependOnClassesThat(
              DescribedPredicate.describe(
                  "a dev.kpssos type outside foundation / generated contracts / this context",
                  clazz -> {
                    String p = clazz.getPackageName();
                    return p.startsWith("dev.kpssos")
                        && !p.startsWith("dev.kpssos.platform.knowledgeengine")
                        && !p.startsWith("dev.kpssos.platform.foundation")
                        && !p.startsWith("dev.kpssos.contracts.generated");
                  }))
          .because(
              "a bounded context uses the foundation + published contracts only — never a sibling context"
                  + " (Curriculum Registry's concept catalog port included) or the app");

  /** No HTTP controller — W5-A is provisioning only; Core stays the authoring authority. */
  @ArchTest
  static final ArchRule no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.knowledgeengine..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("no public authoritative Knowledge Engine route in Wave 5");

  /** The context binds its OWN {@code ContextBoundDataSource}; never the generic {@code spring.datasource.*}. */
  @ArchTest
  static final ArchRule does_not_use_the_generic_spring_datasource =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.knowledgeengine..")
          .should()
          .dependOnClassesThat()
          .haveNameMatching(".*DataSourceProperties")
          .orShould()
          .dependOnClassesThat()
          .haveNameMatching("org.springframework.boot.autoconfigure.jdbc\\..*")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("RuntimeDatabase")
          .because("the Knowledge Engine uses its own bounded-context datasource, never the foundation runtime pool");

  /** No provider connection of any kind: no HTTP client, so no Supabase / Core call can exist here. */
  @ArchTest
  static final ArchRule has_no_outbound_http_client =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.knowledgeengine..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("java.net.http..", "org.springframework.web.client..", "org.springframework.web.reactive.function.client..")
          .because("W5-A is local: the Core snapshot and facts arrive through ports in later slices, never a provider call");

  /** No JPA / Hibernate — explicit SQL only, so auto-DDL is impossible. */
  @ArchTest
  static final ArchRule uses_no_orm =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.knowledgeengine..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("jakarta.persistence..", "javax.persistence..", "org.hibernate..")
          .because("DDL is owned exclusively by the migration runner");

  /** Learning owns learner state and Question Bank owns questions: the Knowledge Engine models neither. */
  @ArchTest
  static final ArchRule owns_no_learner_or_question_state =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.knowledgeengine..")
          .should()
          .haveSimpleNameContaining("Learner")
          .orShould()
          .haveSimpleNameContaining("StudySession")
          .orShould()
          .haveSimpleNameContaining("WrongAnswer")
          .orShould()
          .haveSimpleNameContaining("Mastery")
          .orShould()
          .haveSimpleNameContaining("AnswerKey")
          .orShould()
          .haveSimpleNameContaining("Preparation")
          .because("Learning and Question Bank are separate contexts (§M15.3 / §M18.3)");

  /** Supabase Auth stays the identity authority: no identity or credential model here. */
  @ArchTest
  static final ArchRule creates_no_identity_model =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.knowledgeengine..")
          .should()
          .haveSimpleNameContaining("Supabase")
          .orShould()
          .haveSimpleNameContaining("AuthUser")
          .orShould()
          .haveSimpleNameContaining("Credential")
          .orShould()
          .haveSimpleNameContaining("Email")
          .because("Supabase Auth remains the external identity authority; user ids are plain values");
}
