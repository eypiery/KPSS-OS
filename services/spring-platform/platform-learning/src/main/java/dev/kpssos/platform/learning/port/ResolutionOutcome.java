package dev.kpssos.platform.learning.port;

/**
 * The outcome of resolving one legacy topic reference to concepts (WAVE7_EXECUTION_BRIEF §2 T3 / T9). Only {@link
 * #MAPPED} carries concepts. Concept-level writes happen only when mapping readiness is READY (T9); otherwise the answer
 * is {@link #NOT_READY} and the caller writes zero concept-keyed rows.
 */
public enum ResolutionOutcome {
  /** The effective sealed mapping maps the topic to one or more usable concepts. */
  MAPPED,
  /** The topic is sealed as {@code needs_concept} (never READY: a seal with such a topic is not Learning-ready). */
  NEEDS_CONCEPT,
  /** The mapping cannot be resolved unambiguously. */
  UNRESOLVED_AMBIGUOUS,
  /** The curriculum version has no effective sealed mapping. */
  NO_EFFECTIVE_MAPPING,
  /** The topic is not part of the effective mapping. */
  TOPIC_NOT_IN_EFFECTIVE_MAPPING,
  /** The legacy topic reference is neither a canonical key nor a known legacy UUID. */
  UNKNOWN_TOPIC_KEY,
  /** Mapping readiness is not READY (unsealed, a concept not usable, a redirected concept, a synthetic label outside tests). */
  NOT_READY
}
