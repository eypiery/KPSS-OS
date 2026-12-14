package dev.kpssos.platform;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.Dependency;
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
 * ({@code dev.kpssos.platform.questionbank}). Wave 7 W7-A added Learning ({@code dev.kpssos.platform.learning}). Wave 8
 * W8-A added the Planner ({@code dev.kpssos.platform.planner}). Wave 9 W9-A added Assessment ({@code
 * dev.kpssos.platform.assessment}). The "no business context" rule now bans every <b>other</b> context; a dedicated rule
 * keeps each provisioned context inside its own lane.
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

  private static final java.util.Set<String> LEARNING_PREPARATION_SEAMS = java.util.Set.of("MigratedBaselinePreparationQuery", "BaselineTarget");

  private static final java.util.Set<String> LEARNING_CURRICULUM_SEAMS =
      java.util.Set.of(
          "dev.kpssos.platform.curriculum.TopicConceptMappingLookup",
          "dev.kpssos.platform.curriculum.TopicConceptResolution",
          "dev.kpssos.platform.curriculum.CurriculumIdentity");

  private static final java.util.Set<String> LEARNING_APP_SEAMS =
      java.util.Set.of(
          "dev.kpssos.platform.app.curriculum.KnowledgeEngineConceptCatalogs",
          "dev.kpssos.platform.app.curriculum.KnowledgeEngineConceptCatalogsAssembly");

  /**
   * The Preparation seams the Planner composition may use (WAVE8_EXECUTION_BRIEF §2 T8), taken from W7-H's committed
   * binding classes ({@code app.learning.LearningCompositionConfiguration} / {@code MigratedPreparationAdapter}).
   */
  private static final java.util.Set<String> PLANNER_PREPARATION_SEAMS = java.util.Set.of("MigratedBaselinePreparationQuery", "BaselineTarget");

  /**
   * The curriculum classes outside {@code curriculum.learningmap..} the Planner composition may use: only {@code
   * CurriculumIdentity}. T9 resolves topic keys through W7-H's committed {@code
   * LearningMapAssembly.legacyTopicReferenceResolver}, which lives in {@code curriculum.learningmap}. The Planner is
   * topic-keyed (D-W8-13), so the concept-mapping seams W7-H uses ({@code TopicConceptMappingLookup}, {@code
   * TopicConceptResolution}, {@code curriculum.conceptcatalog}) are not Planner seams.
   */
  private static final java.util.Set<String> PLANNER_CURRICULUM_SEAMS = java.util.Set.of("dev.kpssos.platform.curriculum.CurriculumIdentity");

  private static boolean inPackage(JavaClass clazz, String pkg) {
    String p = clazz.getPackageName();
    return p.equals(pkg) || p.startsWith(pkg + ".");
  }

  /**
   * The exact W7-A seam predicate (WAVE7_EXECUTION_BRIEF §4 W7-A) of {@link
   * #learning_composition_reaches_other_contexts_only_through_their_seams}. A class {@code c} matches (is forbidden) iff
   * any of: (1) {@code c} is in {@code preparation..} and its simple name is not in {MigratedBaselinePreparationQuery,
   * BaselineTarget}; (2) {@code c} is in {@code curriculum..}, outside {@code curriculum.learningmap..} and {@code
   * curriculum.conceptcatalog..}, its full name is not {@code TopicConceptMappingLookup} / {@code TopicConceptResolution}
   * / {@code CurriculumIdentity} and does not start with {@code curriculum.TopicConceptResolution$}; (3) {@code c} is in
   * {@code knowledgeengine..}; (4) {@code c} is in {@code account..} and is not {@code MaterializationEligibilityQuery};
   * (5) {@code c} is in {@code examcatalog..} or {@code questionbank..}; (6) {@code c} is in {@code app..}, outside {@code
   * app.learning..}, and is neither {@code app.curriculum.KnowledgeEngineConceptCatalogs} nor {@code
   * app.curriculum.KnowledgeEngineConceptCatalogsAssembly}. Package-private so the bite test can evaluate the rule.
   */
  static final DescribedPredicate<JavaClass> LEARNING_COMPOSITION_FORBIDDEN_TARGET =
      DescribedPredicate.describe(
          "a class outside the seams the Learning composition may use",
          clazz -> {
            String name = clazz.getName();
            if (inPackage(clazz, "dev.kpssos.platform.preparation")) {
              return !LEARNING_PREPARATION_SEAMS.contains(clazz.getSimpleName());
            }
            if (inPackage(clazz, "dev.kpssos.platform.curriculum")) {
              return !inPackage(clazz, "dev.kpssos.platform.curriculum.learningmap")
                  && !inPackage(clazz, "dev.kpssos.platform.curriculum.conceptcatalog")
                  && !LEARNING_CURRICULUM_SEAMS.contains(name)
                  && !name.startsWith("dev.kpssos.platform.curriculum.TopicConceptResolution$");
            }
            if (inPackage(clazz, "dev.kpssos.platform.knowledgeengine")) {
              return true;
            }
            if (inPackage(clazz, "dev.kpssos.platform.account")) {
              return !clazz.getSimpleName().equals("MaterializationEligibilityQuery");
            }
            if (inPackage(clazz, "dev.kpssos.platform.examcatalog") || inPackage(clazz, "dev.kpssos.platform.questionbank")) {
              return true;
            }
            if (inPackage(clazz, "dev.kpssos.platform.app")) {
              return !inPackage(clazz, "dev.kpssos.platform.app.learning") && !LEARNING_APP_SEAMS.contains(name);
            }
            return false;
          });

  /**
   * The exact W8-A seam predicate (WAVE8_EXECUTION_BRIEF §4 W8-A) of {@link
   * #planner_composition_reaches_other_contexts_only_through_their_seams}, its allowed targets taken from W7-H's committed
   * binding classes. A class {@code c} matches (is forbidden) iff any of: (1) {@code c} is in {@code preparation..} and its
   * simple name is not in {MigratedBaselinePreparationQuery, BaselineTarget} (T8); (2) {@code c} is in {@code
   * curriculum..}, outside {@code curriculum.learningmap..}, and is not {@code CurriculumIdentity} (T9); (3) {@code c} is
   * in {@code knowledgeengine..}, {@code examcatalog..}, {@code questionbank..}, {@code learning..} or {@code
   * assessment..} (the Planner may not reach Learning, T3); (4) {@code c} is in {@code account..} and is not {@code
   * MaterializationEligibilityQuery}; (5) {@code c} is in {@code app..} and outside {@code app.planner..}.
   * Package-private so the bite test can evaluate the rule.
   */
  static final DescribedPredicate<JavaClass> PLANNER_COMPOSITION_FORBIDDEN_TARGET =
      DescribedPredicate.describe(
          "a class outside the seams the Planner composition may use",
          clazz -> {
            if (inPackage(clazz, "dev.kpssos.platform.preparation")) {
              return !PLANNER_PREPARATION_SEAMS.contains(clazz.getSimpleName());
            }
            if (inPackage(clazz, "dev.kpssos.platform.curriculum")) {
              return !inPackage(clazz, "dev.kpssos.platform.curriculum.learningmap") && !PLANNER_CURRICULUM_SEAMS.contains(clazz.getName());
            }
            if (inPackage(clazz, "dev.kpssos.platform.knowledgeengine")
                || inPackage(clazz, "dev.kpssos.platform.examcatalog")
                || inPackage(clazz, "dev.kpssos.platform.questionbank")
                || inPackage(clazz, "dev.kpssos.platform.learning")
                || inPackage(clazz, "dev.kpssos.platform.assessment")) {
              return true;
            }
            if (inPackage(clazz, "dev.kpssos.platform.account")) {
              return !clazz.getSimpleName().equals("MaterializationEligibilityQuery");
            }
            if (inPackage(clazz, "dev.kpssos.platform.app")) {
              return !inPackage(clazz, "dev.kpssos.platform.app.planner");
            }
            return false;
          });

  /** T12 (WAVE9_EXECUTION_BRIEF §2): the Question Bank types only {@code app.assessment.snapshot..} may name. */
  private static final java.util.Set<String> ASSESSMENT_SNAPSHOT_QUESTION_BANK_SEAMS =
      java.util.Set.of(
          "dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver",
          "dev.kpssos.platform.questionbank.derivation.DerivedQuestionArtifacts",
          "dev.kpssos.platform.questionbank.derivation.SecureGradingArtifact",
          "dev.kpssos.platform.questionbank.delivery.AttemptServingQuestionSnapshot",
          "dev.kpssos.platform.questionbank.delivery.DeliveryOption",
          "dev.kpssos.platform.questionbank.delivery.LearnerQuestionArtifact",
          "dev.kpssos.platform.questionbank.domain.QuestionSubject",
          "dev.kpssos.platform.questionbank.domain.Difficulty",
          "dev.kpssos.platform.questionbank.domain.RationaleReleasePolicy");

  /** T12: the seams every {@code app.assessment..} class may name (other than the snapshot-only Question Bank types). */
  private static final java.util.Set<String> ASSESSMENT_COMPOSITION_SEAMS =
      java.util.Set.of(
          "dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicyQuery",
          "dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicy",
          "dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery",
          "dev.kpssos.platform.preparation.BaselineTarget",
          "dev.kpssos.platform.account.MaterializationEligibilityQuery",
          "dev.kpssos.platform.curriculum.CurriculumRegistryRepository",
          "dev.kpssos.platform.curriculum.CurriculumVersion",
          "dev.kpssos.platform.curriculum.CurriculumSubject",
          "dev.kpssos.platform.curriculum.CurriculumTopic");

  /** {@code clazz} is one of {@code fqcns} or a nested ({@code $}) class of one of them (T12). */
  private static boolean listedOrNested(JavaClass clazz, java.util.Set<String> fqcns) {
    String name = clazz.getName();
    return fqcns.contains(name) || fqcns.stream().anyMatch(listed -> name.startsWith(listed + "$"));
  }

  /**
   * The exact W9-A seam rule (WAVE9_EXECUTION_BRIEF §2 T12) of {@link
   * #assessment_composition_reaches_other_contexts_only_through_their_seams}, over (origin, target) because one clause
   * depends on WHERE the dependency starts. A dependency of an {@code app.assessment..} class is forbidden iff its target
   * is: (1) in {@code questionbank..}, unless the origin is in {@code app.assessment.snapshot..} and the target is a
   * listed Question Bank type (or nested in one); (2) in {@code examcatalog..}, {@code preparation..}, {@code account..}
   * or {@code curriculum..} and not a listed seam (or nested in one); (3) in {@code knowledgeengine..}, {@code
   * learning..}, {@code planner..} or any other business context; (4) in {@code app..} outside {@code app.assessment..}.
   * The foundation, the Assessment module, the generated contracts and libraries are always allowed. Package-private so
   * the bite test can evaluate it.
   */
  static boolean assessmentCompositionForbids(JavaClass origin, JavaClass target) {
    if (inPackage(target, "dev.kpssos.platform.questionbank")) {
      return !(inPackage(origin, "dev.kpssos.platform.app.assessment.snapshot")
          && listedOrNested(target, ASSESSMENT_SNAPSHOT_QUESTION_BANK_SEAMS));
    }
    if (inPackage(target, "dev.kpssos.platform.examcatalog")
        || inPackage(target, "dev.kpssos.platform.preparation")
        || inPackage(target, "dev.kpssos.platform.account")
        || inPackage(target, "dev.kpssos.platform.curriculum")) {
      return !listedOrNested(target, ASSESSMENT_COMPOSITION_SEAMS);
    }
    if (inPackage(target, "dev.kpssos.platform.app")) {
      return !inPackage(target, "dev.kpssos.platform.app.assessment");
    }
    if (inPackage(target, "dev.kpssos.platform.foundation") || inPackage(target, "dev.kpssos.platform.assessment")) {
      return false;
    }
    // knowledgeengine, learning, planner and any other business context
    return target.getPackageName().startsWith("dev.kpssos.platform.");
  }

  static final DescribedPredicate<Dependency> ASSESSMENT_COMPOSITION_FORBIDDEN_DEPENDENCY =
      DescribedPredicate.describe(
          "a dependency outside the seams the Assessment composition may use (T12)",
          dependency -> assessmentCompositionForbids(dependency.getOriginClass(), dependency.getTargetClass()));

  /**
   * Only the foundation + Account Lifecycle + Curriculum Registry + Exam Catalog + Preparation +
   * Knowledge Engine + Question Bank + Learning + Planner + Assessment exist.
   */
  @ArchTest
  static final ArchRule no_business_context_package =
      noClasses()
          .should()
          .resideInAnyPackage(
              "..platform.catalog..",
              "..platform.knowledge..")
          .because(
              "only Account Lifecycle (Wave 2 W2-B), Curriculum Registry (Wave 3 W3-B), Exam"
                  + " Catalog (Wave 3 W3-C), Preparation (Wave 3 W3-D), the Knowledge Engine (Wave 5"
                  + " W5-A), the Question Bank (Wave 5 W5-K), Learning (Wave 7 W7-A), the Planner (Wave 8 W8-A)"
                  + " and Assessment (Wave 9 W9-A) are provisioned; every later context starts at its own slice");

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
   * Learning ({@code ..platform.learning..}, Wave 7 W7-A) may depend on the foundation, the generated neutral contracts,
   * its own package and libraries — never the app, never a sibling business context (§M28). A deny-list in the exact
   * form of the six lane rules above: every cross-context input reaches Learning through its own ports
   * ({@code ..platform.learning.port..}), implemented in the composition root (WAVE7_EXECUTION_BRIEF §2 T3 / T12).
   */
  @ArchTest
  static final ArchRule learning_stays_in_its_lane =
      noClasses()
          .that()
          .resideInAPackage("..platform.learning..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              "..platform.app..",
              "..platform.account..",
              "..platform.curriculum..",
              "..platform.examcatalog..",
              "..platform.preparation..",
              "..platform.knowledgeengine..",
              "..platform.questionbank..",
              "..platform.catalog..",
              "..platform.knowledge..",
              "..platform.planner..",
              "..platform.assessment..")
          .because(
              "a bounded context depends only on the foundation + published contracts + itself (§M28);"
                  + " it never reaches into the app or a sibling context");

  /**
   * W7-A (WAVE7_EXECUTION_BRIEF §4 W7-A, T12): the Learning composition ({@code ..platform.app.learning..}, incl. W7-K's
   * {@code app.learning.parity}) reaches other contexts ONLY through their seams — the exact predicate {@link
   * #LEARNING_COMPOSITION_FORBIDDEN_TARGET}. Its bite case is the plain-JUnit {@code LearningCompositionSeamBiteTest}
   * (this class runs on the ArchUnit engine, which never executes plain tests).
   */
  @ArchTest
  static final ArchRule learning_composition_reaches_other_contexts_only_through_their_seams =
      noClasses()
          .that()
          .resideInAPackage("..platform.app.learning..")
          .should()
          .dependOnClassesThat(LEARNING_COMPOSITION_FORBIDDEN_TARGET)
          .allowEmptyShould(true)
          .because("W7-A: the Learning composition builds its cross-context graph only through the contexts' own seams (T12)");

  /** W7-A: the Learning baseline backfill is wired and run only by its own composition package. */
  @ArchTest
  static final ArchRule only_the_learning_composition_reaches_the_learning_backfill =
      noClasses()
          .that()
          .resideInAPackage("..platform.app..")
          .and()
          .resideOutsideOfPackage("..platform.app.learning..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("..platform.learning.backfill..")
          .allowEmptyShould(true)
          .because("W7-A: the Learning backfill is an operator one-shot behind its own switch, never part of normal boot");

  /** W7-A (T12): the Learning shadow consumer is never wired in main — tests and the W7-X driver assemble it. */
  @ArchTest
  static final ArchRule the_composition_never_wires_the_learning_shadow_consumer =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.app..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("..platform.learning.shadow..")
          .allowEmptyShould(true)
          .because("W7-A: the Learning shadow consumer is not wired in Wave 7 (tests assemble it)");

  /**
   * The Planner ({@code ..platform.planner..}, Wave 8 W8-A) may depend on the foundation, the generated neutral contracts,
   * its own package and libraries — never the app, never a sibling business context (§M28), and in particular never
   * Learning (T3: the Preparation scope shape is copied, not imported). A deny-list in the exact form of the lane rules
   * above: every cross-context input reaches the Planner through its own ports ({@code ..platform.planner.port..}),
   * implemented in the composition root (WAVE8_EXECUTION_BRIEF §2 T3 / T12).
   */
  @ArchTest
  static final ArchRule planner_stays_in_its_lane =
      noClasses()
          .that()
          .resideInAPackage("..platform.planner..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              "..platform.app..",
              "..platform.account..",
              "..platform.curriculum..",
              "..platform.examcatalog..",
              "..platform.preparation..",
              "..platform.knowledgeengine..",
              "..platform.questionbank..",
              "..platform.catalog..",
              "..platform.knowledge..",
              "..platform.learning..",
              "..platform.assessment..")
          .because(
              "a bounded context depends only on the foundation + published contracts + itself (§M28);"
                  + " it never reaches into the app or a sibling context");

  /**
   * W8-A (WAVE8_EXECUTION_BRIEF §4 W8-A, T12): the Planner composition ({@code ..platform.app.planner..}, incl. W8-K's
   * {@code app.planner.parity}) reaches other contexts ONLY through their seams — the exact predicate {@link
   * #PLANNER_COMPOSITION_FORBIDDEN_TARGET}. Empty until W8-H lands its composition ({@code allowEmptyShould}). Its bite
   * case is the plain-JUnit {@code PlannerCompositionSeamBiteTest}.
   */
  @ArchTest
  static final ArchRule planner_composition_reaches_other_contexts_only_through_their_seams =
      noClasses()
          .that()
          .resideInAPackage("..platform.app.planner..")
          .should()
          .dependOnClassesThat(PLANNER_COMPOSITION_FORBIDDEN_TARGET)
          .allowEmptyShould(true)
          .because("W8-A: the Planner composition builds its cross-context graph only through the seams of the contexts (T12)");

  /** W8-A (T12): the Planner baseline backfill is wired and run only by its own composition package. */
  @ArchTest
  static final ArchRule only_the_planner_composition_reaches_the_planner_backfill =
      noClasses()
          .that()
          .resideInAPackage("..platform.app..")
          .and()
          .resideOutsideOfPackage("..platform.app.planner..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("..platform.planner.backfill..")
          .allowEmptyShould(true)
          .because("W8-A: the Planner backfill is an operator one-shot behind its own switch, never part of normal boot");

  /** W8-A (T12): the Planner shadow consumer is never wired in main — tests and the W8-X driver assemble it. */
  @ArchTest
  static final ArchRule the_composition_never_wires_the_planner_shadow_consumer =
      noClasses()
          .that()
          .resideInAPackage("dev.kpssos.platform.app..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("..platform.planner.shadow..")
          .allowEmptyShould(true)
          .because("W8-A: the Planner shadow consumer is not wired in Wave 8 (tests assemble it, T12)");

  /**
   * Assessment ({@code ..platform.assessment..}, Wave 9 W9-A) may depend on the foundation, the generated neutral
   * contracts, its own package and libraries — never the app, never a sibling business context (§M28). In particular it
   * never reaches the Question Bank: attempt-time code reads only the Assessment-owned pinned copies (T5). Every
   * cross-context input reaches it through its own ports, implemented in the composition root (WAVE9_EXECUTION_BRIEF §2
   * T1 / T12).
   */
  @ArchTest
  static final ArchRule assessment_stays_in_its_lane =
      noClasses()
          .that()
          .resideInAPackage("..platform.assessment..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage(
              "..platform.app..",
              "..platform.account..",
              "..platform.curriculum..",
              "..platform.examcatalog..",
              "..platform.preparation..",
              "..platform.knowledgeengine..",
              "..platform.questionbank..",
              "..platform.catalog..",
              "..platform.knowledge..",
              "..platform.learning..",
              "..platform.planner..")
          .because(
              "a bounded context depends only on the foundation + published contracts + itself (§M28);"
                  + " it never reaches into the app or a sibling context");

  /**
   * W9-A (WAVE9_EXECUTION_BRIEF §2 T12): the Assessment composition ({@code ..platform.app.assessment..}) reaches other
   * contexts ONLY through their seams — the exact rule {@link #assessmentCompositionForbids}; the Question Bank secure
   * plane only from {@code app.assessment.snapshot..}. Bound at the R2 gate on the combined tree (A, K, S, E, H). Its
   * bite case is the plain-JUnit {@code AssessmentCompositionSeamBiteTest}.
   */
  @ArchTest
  static final ArchRule assessment_composition_reaches_other_contexts_only_through_their_seams =
      classes()
          .that()
          .resideInAPackage("..platform.app.assessment..")
          .should(com.tngtech.archunit.lang.conditions.ArchConditions.onlyHaveDependenciesWhere(
              DescribedPredicate.not(ASSESSMENT_COMPOSITION_FORBIDDEN_DEPENDENCY)))
          .allowEmptyShould(true)
          .because("W9-A: the Assessment composition builds its cross-context graph only through the seams of the contexts (T12)");

  /** W7-A (T12): the curriculum learning-map seam ({@code curriculum.learningmap}) stays curriculum-local. */
  @ArchTest
  static final ArchRule learning_map_seam_stays_curriculum_local =
      noClasses()
          .that()
          .resideInAPackage("..platform.curriculum.learningmap..")
          .should()
          .dependOnClassesThat()
          .resideInAPackage("..platform.learning..")
          .allowEmptyShould(true)
          .because("W7-A: the learning-map seam is curriculum code; Learning reaches it only through its own port");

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

  /** W7-A is provisioning only — Learning exposes NO HTTP route (non-authoritative in Wave 7). */
  @ArchTest
  static final ArchRule learning_has_no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("..platform.learning..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("W7-A has no HTTP route for Learning");

  /** W8-A is provisioning only — the Planner exposes NO HTTP route (non-authoritative in Wave 8). */
  @ArchTest
  static final ArchRule planner_has_no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("..platform.planner..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("W8-A has no HTTP route for the Planner");

  /** W9-A: the Assessment module exposes NO HTTP route; the W9-P transport lives in {@code app.assessment.transport}. */
  @ArchTest
  static final ArchRule assessment_has_no_http_controller =
      noClasses()
          .that()
          .resideInAPackage("..platform.assessment..")
          .should()
          .beAnnotatedWith(org.springframework.web.bind.annotation.RestController.class)
          .orShould()
          .beAnnotatedWith(org.springframework.stereotype.Controller.class)
          .because("W9-A has no HTTP route inside the Assessment module");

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
              "..platform.questionbank..",
              "..platform.learning..",
              "..platform.planner..",
              "..platform.assessment..")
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
