package dev.kpssos.platform.questionbank;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Module-local boundary rules for the Question Bank context (§M28, decision T6). The reactor-wide
 * {@code SpringFoundationBoundaryTest} in {@code platform-app} covers the cross-context ground across
 * every module; this keeps the invariants enforced when {@code platform-question-bank} is built on
 * its own.
 */
@AnalyzeClasses(packages = "dev.kpssos.platform.questionbank", importOptions = ImportOption.DoNotIncludeTests.class)
class QuestionBankArchTest {

  /** The Question Bank depends only on the foundation, the generated neutral contracts and itself. */
  @ArchTest
  static final ArchRule depends_only_on_foundation_and_generated_contracts =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.questionbank..")
          .should()
          .dependOnClassesThat(
              DescribedPredicate.describe(
                  "a dev.kpssos type outside foundation / generated contracts / this context",
                  clazz -> {
                    String p = clazz.getPackageName();
                    return p.startsWith("dev.kpssos")
                        && !p.startsWith("dev.kpssos.platform.questionbank")
                        && !p.startsWith("dev.kpssos.platform.foundation")
                        && !p.startsWith("dev.kpssos.contracts.generated");
                  }))
          .because(
              "a bounded context uses the foundation + published contracts only — concept ids come through the"
                  + " Knowledge Engine query and exam ids through the Exam Catalog query, never a sibling class (§M28)");

  /**
   * The context's code lives only in its root package and its planned sub-packages: {@code domain} /
   * {@code application} (W5-L), {@code delivery} and {@code derivation} (W5-M; lead decision W2-6),
   * {@code baseline} (W5-N) and {@code secret} (the answer-key plane, T6). Anything else is an unplanned
   * sibling package.
   */
  @ArchTest
  static final ArchRule has_no_unplanned_sub_package =
      classes()
          .that()
          .resideInAPackage("dev.kpssos.platform.questionbank..")
          .should()
          .resideInAnyPackage(
              "dev.kpssos.platform.questionbank",
              "dev.kpssos.platform.questionbank.domain..",
              "dev.kpssos.platform.questionbank.application..",
              "dev.kpssos.platform.questionbank.delivery..",
              "dev.kpssos.platform.questionbank.derivation..",
              "dev.kpssos.platform.questionbank.baseline..",
              "dev.kpssos.platform.questionbank.secret..")
          .because("the Question Bank's package plan is closed (WAVE5_EXECUTION_BRIEF §3.4)");

  /**
   * Decision T6: learner-facing delivery code has no path to the answer-key plane. The rule must hold
   * from the moment W5-M adds the first delivery class, so it is allowed to start out empty.
   *
   * <p>Delivery code also never touches the authoring draft plane ({@code QuestionDraftRevision*}):
   * a draft body holds the answer key, rubric and rationale too.
   *
   * <p>Lead decision W2-6 (WAVE5_EXECUTION_BRIEF §7): this rule stays as written (T6). The secret-reading
   * {@code QuestionArtifactDeriver} lives in {@code questionbank.derivation} (W5-M), is the only reader of
   * the secret repository and writes derived artifacts; {@code delivery} reads derived artifacts only.
   */
  @ArchTest
  static final ArchRule delivery_never_depends_on_the_secret_plane =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.questionbank.delivery..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("dev.kpssos.platform.questionbank.secret..")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleNameStartingWith("QuestionVersionSecret")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleNameStartingWith("QuestionDraftRevision")
          .allowEmptyShould(true)
          .because("decision T6: the answer key (published or draft) never reaches learner delivery code");

  /**
   * Lead decision W2-6 (W5-M): {@code questionbank.derivation} is the ONLY reader of the answer-key plane. No other
   * package — root, domain, application, delivery, baseline — may depend on a {@code QuestionVersionSecret*} type (the
   * secret row, its reader and its Postgres adapter all live in {@code derivation}). The planned {@code secret}
   * sub-package (T6) is the plane itself and stays allowed.
   */
  @ArchTest
  static final ArchRule only_derivation_reads_the_secret_plane =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.questionbank..")
          .and()
          .resideOutsideOfPackages("dev.kpssos.platform.questionbank.derivation..", "dev.kpssos.platform.questionbank.secret..")
          .should()
          .dependOnClassesThat()
          .haveSimpleNameStartingWith("QuestionVersionSecret")
          .because("lead decision W2-6: the deriver in questionbank.derivation is the only reader of the answer key (T6)");

  /**
   * Lead decision W2-6 (W5-M): learner delivery reads DERIVED artifacts only, through its own port ({@code
   * LearnerQuestionArtifactSource}); it never depends on the deriver's package, so it cannot name the secure grading
   * artifact, the secret reader or the secure DataSource adapter. (The dependency runs the other way: the deriver builds
   * the delivery artifact types and implements the delivery port.)
   */
  @ArchTest
  static final ArchRule delivery_never_depends_on_derivation =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.questionbank.delivery..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("dev.kpssos.platform.questionbank.derivation..")
          .because("lead decision W2-6: delivery reads derived artifacts only; the secure plane lives in derivation");

  /**
   * The answer-key derivation never reads the authoring draft plane either: published artifacts come from the immutable
   * version rows, never from a draft body (which also holds the key).
   */
  @ArchTest
  static final ArchRule derivation_never_reads_the_draft_plane =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.questionbank.derivation..")
          .should()
          .dependOnClassesThat()
          .haveSimpleNameStartingWith("QuestionDraftRevision")
          .orShould()
          .dependOnClassesThat()
          .resideInAPackage("dev.kpssos.platform.questionbank.application..")
          .because("derived artifacts come from immutable published versions only (W5-M)");

  /** No HTTP controller — W5-K is provisioning only. */
  @ArchTest
  static final ArchRule no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.questionbank..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("no public Question Bank route in W5-K");

  /** The context binds its OWN {@code ContextBoundDataSource}; never the generic {@code spring.datasource.*}. */
  @ArchTest
  static final ArchRule does_not_use_the_generic_spring_datasource =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.questionbank..")
          .should()
          .dependOnClassesThat()
          .haveNameMatching(".*DataSourceProperties")
          .orShould()
          .dependOnClassesThat()
          .haveNameMatching("org.springframework.boot.autoconfigure.jdbc\\..*")
          .orShould()
          .dependOnClassesThat()
          .haveSimpleName("RuntimeDatabase")
          .because("the Question Bank uses its own bounded-context datasources, never the foundation runtime pool");

  /** No provider connection of any kind: no HTTP client. */
  @ArchTest
  static final ArchRule has_no_outbound_http_client =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.questionbank..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("java.net.http..", "org.springframework.web.client..", "org.springframework.web.reactive.function.client..")
          .because("W5-K is local: no provider call exists in the Question Bank");

  /** No JPA / Hibernate — explicit SQL only, so auto-DDL is impossible. */
  @ArchTest
  static final ArchRule uses_no_orm =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.questionbank..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("jakarta.persistence..", "javax.persistence..", "org.hibernate..")
          .because("DDL is owned exclusively by the migration runner");

  /** Learning owns learner state and attempts; the Knowledge Engine owns concepts: the Question Bank models neither. */
  @ArchTest
  static final ArchRule owns_no_learner_or_concept_state =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.questionbank..")
          .should()
          .haveSimpleNameContaining("StudySession")
          .orShould()
          .haveSimpleNameContaining("WrongAnswer")
          .orShould()
          .haveSimpleNameContaining("Mastery")
          .orShould()
          .haveSimpleNameContaining("Preparation")
          .orShould()
          .haveSimpleNameContaining("ConceptCatalog")
          .because("Learning, Preparation and the Knowledge Engine are separate contexts (§M15.3 / §M18.3)");

  /** Supabase Auth stays the identity authority: no identity or credential model here. */
  @ArchTest
  static final ArchRule creates_no_identity_model =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.questionbank..")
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
