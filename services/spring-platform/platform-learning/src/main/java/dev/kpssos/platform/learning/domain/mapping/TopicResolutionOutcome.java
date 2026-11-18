package dev.kpssos.platform.learning.domain.mapping;

/**
 * W7-D2 — the outcome of resolving one legacy topic reference to concepts, as the pure domain sees it.
 *
 * <p>The seven constants are, name for name, the {@code ResolutionOutcome} values fixed by WAVE7_EXECUTION_BRIEF §2 T3
 * for {@code ConceptResolutionPort}. The domain keeps its own enum so the merge policy, the re-key planner and their
 * TypeScript mirror stay free of port types; a caller maps a port answer with {@code valueOf(outcome.name())}.
 * Only {@link #MAPPED} carries concepts.
 */
public enum TopicResolutionOutcome {
  MAPPED,
  NEEDS_CONCEPT,
  UNRESOLVED_AMBIGUOUS,
  NO_EFFECTIVE_MAPPING,
  TOPIC_NOT_IN_EFFECTIVE_MAPPING,
  UNKNOWN_TOPIC_KEY,
  NOT_READY
}
