package dev.kpssos.platform.curriculum;

import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.EvaluationResult;
import dev.kpssos.platform.knowledgeengine.KeFixtureMarker;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Proves the NARROWED W3-B Concept-ownership guard still bites. W3-B banned the word "Concept" outright;
 * W3-E narrows that to "Curriculum owns the MAPPING, never the Concept". A narrowing is only safe if it
 * still catches the leaks the original rule existed for — so every rule is evaluated against deliberate
 * leaks ({@link LeakFixtures}) and must report a violation for each, while the legitimate mapping and
 * ID-only reference types must pass.
 */
class ConceptOwnershipGuardTest {

  private static final List<Class<?>> CONCEPT_OWNERSHIP_LEAKS =
      List.of(
          LeakFixtures.Concept.class,
          LeakFixtures.ConceptEntity.class,
          LeakFixtures.ConceptAggregate.class,
          LeakFixtures.ConceptRepository.class,
          LeakFixtures.PostgresConceptRepository.class,
          LeakFixtures.ConceptService.class,
          LeakFixtures.ConceptRegistry.class,
          LeakFixtures.ConceptLifecycleService.class,
          LeakFixtures.ConceptCreationService.class,
          LeakFixtures.ConceptAliasStore.class,
          LeakFixtures.ConceptRedirectResolver.class,
          LeakFixtures.ConceptMergeService.class,
          LeakFixtures.ConceptSplitService.class,
          LeakFixtures.ConceptDeprecationService.class,
          LeakFixtures.ConceptSubjectTaxonomy.class);

  private static JavaClasses imported(Class<?>... classes) {
    return new ClassFileImporter().importClasses(classes);
  }

  private static EvaluationResult evaluate(ArchRule rule, Class<?>... classes) {
    return rule.evaluate(imported(classes));
  }

  // ---- the forbidden-name rule --------------------------------------------------------------------

  @Test
  void every_concept_aggregate_repository_service_and_lifecycle_leak_is_caught_by_the_forbidden_name_rule() {
    for (Class<?> leak : CONCEPT_OWNERSHIP_LEAKS) {
      EvaluationResult result = evaluate(CurriculumConceptOwnershipRules.NO_CONCEPT_AGGREGATE_REPOSITORY_SERVICE_OR_LIFECYCLE, leak);
      assertThat(result.hasViolation()).as("the forbidden-name rule must catch %s", leak.getSimpleName()).isTrue();
    }
  }

  // ---- the allow-list rule ------------------------------------------------------------------------

  @Test
  void every_concept_named_leak_is_also_caught_by_the_allow_list_rule() {
    for (Class<?> leak : CONCEPT_OWNERSHIP_LEAKS) {
      EvaluationResult result = evaluate(CurriculumConceptOwnershipRules.CONCEPT_NAMED_TYPES_ARE_ID_ONLY_REFERENCES_OR_MAPPING_TYPES, leak);
      assertThat(result.hasViolation()).as("the allow-list rule must catch %s", leak.getSimpleName()).isTrue();
    }
  }

  @Test
  void an_unknown_concept_named_type_is_refused_even_though_no_forbidden_pattern_names_it() {
    // ConceptSnapshot is not a repository/service/lifecycle by name — the allow-list is what stops it
    assertThat(evaluate(CurriculumConceptOwnershipRules.NO_CONCEPT_AGGREGATE_REPOSITORY_SERVICE_OR_LIFECYCLE, LeakFixtures.ConceptSnapshot.class).hasViolation()).isFalse();
    assertThat(evaluate(CurriculumConceptOwnershipRules.CONCEPT_NAMED_TYPES_ARE_ID_ONLY_REFERENCES_OR_MAPPING_TYPES, LeakFixtures.ConceptSnapshot.class).hasViolation()).isTrue();
  }

  // ---- what must still be allowed -----------------------------------------------------------------

  @Test
  void the_mapping_types_the_id_only_reference_and_the_consumer_seam_are_allowed() {
    JavaClasses allowed =
        imported(
            ConceptRef.class,
            ConceptUsability.class,
            ConceptCatalogView.class,
            TopicConceptMapping.class,
            TopicConceptMappingIdentity.class,
            TopicConceptMappingLookup.class,
            TopicConceptMappingRepository.class,
            PostgresTopicConceptMappingRepository.class,
            TopicConceptMappingService.class,
            TopicConceptResolution.class);

    assertThat(CurriculumConceptOwnershipRules.CONCEPT_NAMED_TYPES_ARE_ID_ONLY_REFERENCES_OR_MAPPING_TYPES.evaluate(allowed).hasViolation()).isFalse();
    assertThat(CurriculumConceptOwnershipRules.NO_CONCEPT_AGGREGATE_REPOSITORY_SERVICE_OR_LIFECYCLE.evaluate(allowed).hasViolation()).isFalse();
  }

  @Test
  void a_mapping_repository_is_not_mistaken_for_a_concept_repository() {
    // "TopicConceptMappingRepository" contains "Concept" and ends in "Repository" — it must NOT match the forbidden pattern
    assertThat("TopicConceptMappingRepository".matches(CurriculumConceptOwnershipRules.FORBIDDEN_CONCEPT_OWNERSHIP_NAME)).isFalse();
    assertThat("PostgresTopicConceptMappingRepository".matches(CurriculumConceptOwnershipRules.FORBIDDEN_CONCEPT_OWNERSHIP_NAME)).isFalse();
    assertThat("ConceptRepository".matches(CurriculumConceptOwnershipRules.FORBIDDEN_CONCEPT_OWNERSHIP_NAME)).isTrue();
    assertThat("PostgresConceptRepository".matches(CurriculumConceptOwnershipRules.FORBIDDEN_CONCEPT_OWNERSHIP_NAME)).isTrue();
  }

  // ---- no Knowledge Engine dependency ---------------------------------------------------------------

  @Test
  void a_dependency_on_a_knowledge_engine_package_from_inside_curriculum_is_caught() {
    EvaluationResult leak = evaluate(CurriculumConceptOwnershipRules.NO_KNOWLEDGE_ENGINE_DEPENDENCY, LeakFixtures.KnowledgeEngineLeak.class, KeFixtureMarker.class);

    assertThat(leak.hasViolation()).isTrue();
    assertThat(leak.getFailureReport().getDetails()).anyMatch(d -> d.contains("KnowledgeEngineLeak"));
  }

  @Test
  void curriculum_types_that_do_not_touch_the_knowledge_engine_pass() {
    assertThat(evaluate(CurriculumConceptOwnershipRules.NO_KNOWLEDGE_ENGINE_DEPENDENCY, TopicConceptMapping.class, TopicConceptMappingService.class, ConceptRef.class).hasViolation()).isFalse();
  }
}
