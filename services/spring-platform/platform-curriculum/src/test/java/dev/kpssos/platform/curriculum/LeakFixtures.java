package dev.kpssos.platform.curriculum;

import dev.kpssos.platform.knowledgeengine.KeFixtureMarker;

/**
 * DELIBERATE ownership leaks, used ONLY by ConceptOwnershipGuardTest to prove the narrowed Concept
 * ownership guard still bites. Each nested type is exactly the kind of thing Curriculum Registry must
 * never contain. They live in src/test and are never analysed by the production rule run (which imports
 * main classes only).
 */
final class LeakFixtures {

  private LeakFixtures() {}

  static final class Concept {}

  static final class ConceptEntity {}

  static final class ConceptAggregate {}

  static final class ConceptRepository {}

  static final class PostgresConceptRepository {}

  static final class ConceptService {}

  static final class ConceptRegistry {}

  static final class ConceptLifecycleService {}

  static final class ConceptCreationService {}

  static final class ConceptAliasStore {}

  static final class ConceptRedirectResolver {}

  static final class ConceptMergeService {}

  static final class ConceptSplitService {}

  static final class ConceptDeprecationService {}

  static final class ConceptSubjectTaxonomy {}

  /** Not on the forbidden-name list, but NOT on the allow-list either: an unknown Concept-named type is refused. */
  static final class ConceptSnapshot {}

  /** A class inside Curriculum that depends on a Knowledge Engine package. */
  static final class KnowledgeEngineLeak {
    String leak() {
      return KeFixtureMarker.touch();
    }
  }
}
