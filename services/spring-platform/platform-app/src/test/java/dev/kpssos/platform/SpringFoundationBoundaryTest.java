package dev.kpssos.platform;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;

/**
 * Machine-enforced Spring modular-monolith boundaries (§M9.6 "SPRING BOUNDARY ENFORCEMENT" +
 * §M28). Comments are not the enforcement — these rules are.
 *
 * <p>Wave 2 W2-B added the first business bounded context, Account Lifecycle
 * ({@code dev.kpssos.platform.account}). Wave 3 W3-B added Curriculum Registry
 * ({@code dev.kpssos.platform.curriculum}). Wave 3 W3-C added Exam Catalog
 * ({@code dev.kpssos.platform.examcatalog}). Wave 3 W3-D added Preparation
 * ({@code dev.kpssos.platform.preparation}). Wave 5 W5-A added the Knowledge Engine
 * ({@code dev.kpssos.platform.knowledgeengine}). Wave 5 W5-K added the Question Bank
 * ({@code dev.kpssos.platform.questionbank}). The "no business context" rule now bans every
 * <b>other</b> context; a dedicated rule keeps each provisioned context inside its own lane.
 *
 * <p>Wave 5 W5-W wired the cross-context ports in the composition root. The {@code *_composition_*}
 * rules keep that bridge narrow: the Question Bank adapters reach the Knowledge Engine only through
 * its published query package and the Exam Catalog only through its repository port and records; the
 * operator backfill is reachable only from its own app package; the W5-L stub port is never wired.
 */
@AnalyzeClasses(packages = "dev.kpssos.platform", importOptions = com.tngtech.archunit.core.importer.ImportOption.DoNotIncludeTests.class)
class SpringFoundationBoundaryTest {

  private static final DescribedPredicate<JavaClass> OWN_OR_GENERATED_CONTRACTS =
      DescribedPredicate.describe(
          "dev.kpssos.platform.. or the generated neutral contracts",
          clazz ->
              clazz.getPackageName().startsWith("dev.kpssos.platform")
                  || clazz.getPackageName().startsWith("dev.kpssos.contracts.generated"));

  /**
   * Only the foundation + Account Lifecycle + Curriculum Registry + Exam Catalog + Preparation +
   * Knowledge Engine + Question Bank exist.
   */
  @ArchTest
  static final ArchRule no_business_context_package =
      noClasses()
          .should()
          .resideInAnyPackage(
              "..platform.catalog..",
              "..platform.knowledge..",
              "..platform.learning..",
              "..platform.planner..",
              "..platform.assessment..")
          .because(
              "only Account Lifecycle (Wave 2 W2-B), Curriculum Registry (Wave 3 W3-B), Exam"
                  + " Catalog (Wave 3 W3-C), Preparation (Wave 3 W3-D), the Knowledge Engine (Wave 5"
                  + " W5-A) and the Question Bank (Wave 5 W5-K) are provisioned; every later context"
                  + " starts at its own slice");

  /**
   * Account Lifecycle ({@code ..platform.account..}) may depend on the foundation, the
   * generated neutral contracts and its own package — never the app, never a sibling
   * business context's internals (§M28).
   */
  @ArchTest
  static final ArchRule account_lifecycle_stays_in_its_lane =
      noClasses()
          .that()
          .resideInAPackage("..platform.account..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              "..platform.app..",
              "..platform.preparation..",
              "..platform.examcatalog..",
              "..platform.catalog..",
              "..platform.curriculum..",
              "..platform.knowledgeengine..",
              "..platform.knowledge..",
              "..platform.questionbank..",
              "..platform.learning..",
              "..platform.planner..",
              "..platform.assessment..")
          .because(
              "a bounded context depends only on the foundation + published contracts + itself (§M28);"
                  + " it never reaches into the app or a sibling context");

  /**
   * Curriculum Registry ({@code ..platform.curriculum..}) may depend on the foundation, the
   * generated neutral contracts and its own package — never the app, never a sibling business
   * context's internals (§M28). In particular it must not reach into Account Lifecycle, and
   * must not create Exam Catalog / Preparation persistence (those are later slices, W3-C/W3-D).
   */
  @ArchTest
  static final ArchRule curriculum_registry_stays_in_its_lane =
      noClasses()
          .that()
          .resideInAPackage("..platform.curriculum..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              "..platform.app..",
              "..platform.account..",
              "..platform.preparation..",
              "..platform.examcatalog..",
              "..platform.catalog..",
              "..platform.knowledgeengine..",
              "..platform.knowledge..",
              "..platform.questionbank..",
              "..platform.learning..",
              "..platform.planner..",
              "..platform.assessment..")
          .because(
              "a bounded context depends only on the foundation + published contracts + itself (§M28);"
                  + " it never reaches into the app or a sibling context");

  /**
   * Exam Catalog ({@code ..platform.examcatalog..}) may depend on the foundation, the generated
   * neutral contracts and its own package — never the app, never a sibling business context's
   * internals (§M28). In particular it must not reach into Account Lifecycle or Curriculum
   * Registry (`curriculumSubjectId` is an ID-only value, never a repository call), and must not
   * create Preparation persistence (a later slice, W3-D).
   */
  @ArchTest
  static final ArchRule exam_catalog_stays_in_its_lane =
      noClasses()
          .that()
          .resideInAPackage("..platform.examcatalog..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              "..platform.app..",
              "..platform.account..",
              "..platform.curriculum..",
              "..platform.preparation..",
              "..platform.catalog..",
              "..platform.knowledgeengine..",
              "..platform.knowledge..",
              "..platform.questionbank..",
              "..platform.learning..",
              "..platform.planner..",
              "..platform.assessment..")
          .because(
              "a bounded context depends only on the foundation + published contracts + itself (§M28);"
                  + " it never reaches into the app or a sibling context");

  /**
   * Preparation ({@code ..platform.preparation..}) may depend on the foundation, the generated
   * neutral contracts and its own package — never the app, never a sibling business context's
   * internals (§M28). In particular it must not reach into Account Lifecycle, Curriculum Registry
   * or Exam Catalog ({@code examVersionId} / {@code curriculumVersionId} are ID-only pins, never a
   * repository call), and must not touch Learning-owned data (a later wave).
   */
  @ArchTest
  static final ArchRule preparation_stays_in_its_lane =
      noClasses()
          .that()
          .resideInAPackage("..platform.preparation..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              "..platform.app..",
              "..platform.account..",
              "..platform.curriculum..",
              "..platform.examcatalog..",
              "..platform.catalog..",
              "..platform.knowledgeengine..",
              "..platform.knowledge..",
              "..platform.questionbank..",
              "..platform.learning..",
              "..platform.planner..",
              "..platform.assessment..")
          .because(
              "a bounded context depends only on the foundation + published contracts + itself (§M28);"
                  + " it never reaches into the app or a sibling context");

  /**
   * Knowledge Engine ({@code ..platform.knowledgeengine..}) may depend on the foundation, the
   * generated neutral contracts and its own package — never the app, never a sibling business
   * context's internals (§M28). In particular it must not reach into Curriculum Registry (whose
   * concept catalog is a port Curriculum owns) or any Learning / Question Bank model.
   */
  @ArchTest
  static final ArchRule knowledge_engine_stays_in_its_lane =
      noClasses()
          .that()
          .resideInAPackage("..platform.knowledgeengine..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              "..platform.app..",
              "..platform.account..",
              "..platform.curriculum..",
              "..platform.examcatalog..",
              "..platform.preparation..",
              "..platform.catalog..",
              "..platform.knowledge..",
              "..platform.questionbank..",
              "..platform.learning..",
              "..platform.planner..",
              "..platform.assessment..")
          .because(
              "a bounded context depends only on the foundation + published contracts + itself (§M28);"
                  + " it never reaches into the app or a sibling context");

  /**
   * Question Bank ({@code ..platform.questionbank..}) may depend on the foundation, the generated
   * neutral contracts and its own package — never the app, never a sibling business context's
   * internals (§M28). Concept ids are validated through the Knowledge Engine's published query and
   * exam ids through the Exam Catalog's (ID-only references), never through a sibling class.
   */
  @ArchTest
  static final ArchRule question_bank_stays_in_its_lane =
      noClasses()
          .that()
          .resideInAPackage("..platform.questionbank..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              "..platform.app..",
              "..platform.account..",
              "..platform.curriculum..",
              "..platform.examcatalog..",
              "..platform.preparation..",
              "..platform.knowledgeengine..",
              "..platform.catalog..",
              "..platform.knowledge..",
              "..platform.learning..",
              "..platform.planner..",
              "..platform.assessment..")
          .because(
              "a bounded context depends only on the foundation + published contracts + itself (§M28);"
                  + " it never reaches into the app or a sibling context");

  /**
   * W5-W: the Question Bank composition adapters bridge to the Knowledge Engine ONLY through its
   * in-process query package ({@code knowledgeEngine.getConceptUsability} v1), never its graph,
   * backfill, shadow or persistence internals.
   */
  @ArchTest
  static final ArchRule question_bank_composition_reaches_the_knowledge_engine_only_through_its_query =
      noClasses()
          .that()
          .resideInAPackage("..platform.app.questionbank..")
          .should()
          .dependOnClassesThat(
              DescribedPredicate.describe(
                  "a Knowledge Engine class outside knowledgeengine.query",
                  clazz ->
                      clazz.getPackageName().startsWith("dev.kpssos.platform.knowledgeengine")
                          && !clazz.getPackageName().startsWith("dev.kpssos.platform.knowledgeengine.query")))
          .because("W5-W: the concept-usability port is answered by the published KE query only (§M28)");

  /**
   * W5-W: the Question Bank composition adapters read the Exam Catalog ONLY through its repository
   * port and its immutable published records — never its publication service, sources or persistence.
   */
  @ArchTest
  static final ArchRule question_bank_composition_reads_the_exam_catalog_only_through_its_repository_port =
      noClasses()
          .that()
          .resideInAPackage("..platform.app.questionbank..")
          .should()
          .dependOnClassesThat(
              DescribedPredicate.describe(
                  "an Exam Catalog class other than ExamCatalogRepository / ExamVersion / ExamVersionSection",
                  clazz ->
                      clazz.getPackageName().startsWith("dev.kpssos.platform.examcatalog")
                          && !java.util.Set.of("ExamCatalogRepository", "ExamVersion", "ExamVersionSection").contains(clazz.getSimpleName())))
          .because("W5-W: the exam-version port is a read of published versions only (examCatalog.getExamVersion v1)");

  /** W5-W: the operator backfill is wired and run only by its own composition package — never a route or another adapter. */
  @ArchTest
  static final ArchRule only_the_knowledge_engine_composition_reaches_the_backfill =
      noClasses()
          .that()
          .resideInAPackage("..platform.app..")
          .and()
          .resideOutsideOfPackage("..platform.app.knowledgeengine..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("..platform.knowledgeengine.backfill..")
          .because("W5-W: the authoring backfill is an operator one-shot behind its own switch, never part of normal boot");

  /** W5-W2: the Question Bank baseline import is wired and run only by the Question Bank composition package. */
  @ArchTest
  static final ArchRule only_the_question_bank_composition_reaches_the_baseline_import =
      noClasses()
          .that()
          .resideInAPackage("..platform.app..")
          .and()
          .resideOutsideOfPackage("..platform.app.questionbank..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("..platform.questionbank.baseline..")
          .because("W5-W2: the baseline import is an operator one-shot behind its own switch, never part of normal boot");

  /**
   * W5-W2: the Curriculum composition bridges to the Knowledge Engine ONLY through its in-process query package
   * ({@code knowledgeEngine.getConceptUsability} v1); Curriculum itself still never depends on the Knowledge Engine.
   */
  @ArchTest
  static final ArchRule curriculum_composition_reaches_the_knowledge_engine_only_through_its_query =
      noClasses()
          .that()
          .resideInAPackage("..platform.app.curriculum..")
          .should()
          .dependOnClassesThat(
              DescribedPredicate.describe(
                  "a Knowledge Engine class outside knowledgeengine.query",
                  clazz ->
                      clazz.getPackageName().startsWith("dev.kpssos.platform.knowledgeengine")
                          && !clazz.getPackageName().startsWith("dev.kpssos.platform.knowledgeengine.query")))
          .because("W5-W2: the concept catalog is answered by the published KE query only (§M28)");

  /** W5-W2: the shadow consumer stays unwired in Wave 5 (brief §7 W6-2 / W6-4) — no app class names it. */
  @ArchTest
  static final ArchRule the_composition_never_wires_the_shadow_consumer =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.app..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("..platform.knowledgeengine.shadow..")
          .because("W5-W2: the Knowledge Engine shadow consumer is not wired in Wave 5 (tests assemble it)");

  /** W5-W: the W5-L stub concept port is a test double; production wiring never names it. */
  @ArchTest
  static final ArchRule the_composition_never_wires_the_stub_concept_port =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.app..")
          .should()
          .dependOnClassesThat()
          .haveSimpleName("StubConceptUsabilityPort")
          .because("W5-W: concept usability comes from the Knowledge Engine query or fails closed, never a fixed stub set");

  /**
   * W2-B is provisioning only — Account Lifecycle exposes NO command authority. No HTTP
   * controller lives in its package (a public account command / cutover route is a later
   * stage, §M12.4 Stage 6+).
   */
  @ArchTest
  static final ArchRule account_lifecycle_has_no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("..platform.account..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("W2-B has no account command authority — no public authoritative account route");

  /**
   * W3-B is provisioning + local import/publish only — Curriculum Registry exposes NO public
   * HTTP command authority (the neutral contract commands/queries are wired by a later slice).
   */
  @ArchTest
  static final ArchRule curriculum_registry_has_no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("..platform.curriculum..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("W3-B has no public HTTP command route for Curriculum Registry");

  /**
   * W3-C is provisioning + local import/publish only — Exam Catalog exposes NO public HTTP
   * command authority (the neutral contract commands/queries are wired by a later slice).
   */
  @ArchTest
  static final ArchRule exam_catalog_has_no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("..platform.examcatalog..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("W3-C has no public HTTP command route for Exam Catalog");

  /**
   * W3-D is local implementation only — Preparation exposes NO public HTTP command authority (a
   * production route or BFF cutover is a later, separately authorized slice).
   */
  @ArchTest
  static final ArchRule preparation_has_no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("..platform.preparation..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("W3-D has no public HTTP command route for Preparation");

  /**
   * W5-A is provisioning only — the Knowledge Engine exposes NO public HTTP command authority (Core
   * stays the authoring authority throughout Wave 5; the shadow is non-authoritative).
   */
  @ArchTest
  static final ArchRule knowledge_engine_has_no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("..platform.knowledgeengine..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("W5-A has no public HTTP command route for the Knowledge Engine");

  /** W5-K is provisioning only — the Question Bank exposes NO public HTTP route. */
  @ArchTest
  static final ArchRule question_bank_has_no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("..platform.questionbank..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("W5-K has no public HTTP route for the Question Bank");

  /** The ONLY cross-package dev.kpssos dependency is the generated neutral contracts (M9.1). */
  @ArchTest
  static final ArchRule only_neutral_contracts_are_consumed_from_outside =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform..")
          .should()
          .dependOnClassesThat(
              DescribedPredicate.describe(
                  "a dev.kpssos type that is neither platform code nor a generated contract",
                  clazz ->
                      clazz.getPackageName().startsWith("dev.kpssos")
                          && !OWN_OR_GENERATED_CONTRACTS.test(clazz)))
          .because("no Node source is imported; contracts are consumed only as generated Java");

  /** The technical foundation must not depend on the application module (cheap extraction path). */
  @ArchTest
  static final ArchRule foundation_does_not_depend_on_app =
      noClasses()
          .that()
          .resideInAPackage("..platform.foundation..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("..platform.app..")
          .because("a bounded context must be extractable without untangling the app");

  /** The technical foundation must not depend on a business context either. */
  @ArchTest
  static final ArchRule foundation_does_not_depend_on_a_business_context =
      noClasses()
          .that()
          .resideInAPackage("..platform.foundation..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              "..platform.account..",
              "..platform.curriculum..",
              "..platform.examcatalog..",
              "..platform.preparation..",
              "..platform.knowledgeengine..",
              "..platform.questionbank..")
          .because("technical primitives never depend on a business context (§M9.6)");

  /** No cross-context / any-schema data-access shortcut helper. */
  @ArchTest
  static final ArchRule no_cross_schema_query_helper =
      noClasses()
          .should()
          .haveSimpleNameContaining("AnySchema")
          .orShould()
          .haveSimpleNameContaining("CrossSchema")
          .orShould()
          .haveSimpleNameContaining("MultiSchema")
          .because("ownership must be explicit — no queryAnySchema(...) style helper (§M28)");

  /** Exactly one Spring Boot application — this is one modular monolith, not many services. */
  @ArchTest
  static final ArchRule single_spring_boot_application =
      classes()
          .that()
          .areAnnotatedWith(org.springframework.boot.autoconfigure.SpringBootApplication.class)
          .should()
          .haveFullyQualifiedName("dev.kpssos.platform.app.PlatformApplication")
          .because("one modular-monolith landing zone (§M28)");

  /** Foundation + business code must not name a Supabase service_role / admin credential. */
  @ArchTest
  static final ArchRule no_service_role_reference =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform..")
          .should()
          .dependOnClassesThat()
          .haveSimpleNameContaining("ServiceRole")
          .because("no Supabase service_role / runtime admin credential in the Spring runtime");
}
