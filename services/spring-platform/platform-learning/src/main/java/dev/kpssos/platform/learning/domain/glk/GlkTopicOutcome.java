package dev.kpssos.platform.learning.domain.glk;

/**
 * W7-D1 — the concept-resolution outcome of one legacy topic row, as the GLK rule sees it.
 *
 * <p>Name for name the {@code ResolutionOutcome} values fixed by WAVE7_EXECUTION_BRIEF §2 T3 for {@code
 * ConceptResolutionPort} (and the TS mirror's {@code LEARNING_CONCEPT_RESOLUTION_OUTCOMES}). The rule keeps its own enum
 * so the domain and its golden stay free of port types (the W7-D2 {@code TopicResolutionOutcome} precedent); a caller
 * maps a port answer with {@code valueOf(outcome.name())}. Every value other than {@link #MAPPED} makes the row an
 * {@link GlkUnmappedTopic}.
 */
public enum GlkTopicOutcome {
  MAPPED,
  NEEDS_CONCEPT,
  UNRESOLVED_AMBIGUOUS,
  NO_EFFECTIVE_MAPPING,
  TOPIC_NOT_IN_EFFECTIVE_MAPPING,
  UNKNOWN_TOPIC_KEY,
  NOT_READY
}
