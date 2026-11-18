package dev.kpssos.platform.learning.port;

import java.util.UUID;

/**
 * The Learning side of the curriculum learning-map seam (WAVE7_EXECUTION_BRIEF §1 C12, §2 T3 / T9 / T12). Implemented
 * in the composition root by W7-H's {@code CurriculumConceptResolutionAdapter} over the curriculum's topic reference
 * resolver, its {@code TopicConceptMappingLookup}, the learning mapping readiness and the effective mapping snapshot
 * reader; tests use fakes over W7-D2's synthetic sealed-mapping fixtures. platform-learning itself cannot enumerate the
 * curriculum's topics: every topic and concept fact comes through this port.
 *
 * <p>The curriculum version is always the learner's attributed pin ({@link PreparationScope.Attributed}).
 */
public interface ConceptResolutionPort {

  /**
   * Resolves one raw legacy topic reference to concepts through the chain of C12, readiness-gated (T9).
   *
   * @param curriculumVersionId the learner's pinned curriculum version
   * @param rawTopicRef the raw legacy {@code topic_id} (a canonical key, or a pre-normalisation Core topic UUID)
   */
  ConceptResolution resolve(UUID curriculumVersionId, String rawTopicRef);

  /**
   * The deterministic curriculum topic id of one raw legacy topic reference; needs no concept mapping.
   *
   * @param curriculumVersionId the learner's pinned curriculum version
   * @param rawTopicRef the raw legacy {@code topic_id}
   */
  TopicRefResolution curriculumTopicId(UUID curriculumVersionId, String rawTopicRef);

  /**
   * The effective mapping's whole per-concept fan-in: {@link ConceptFanInResult.Available} only for the effective sealed
   * mapping of its curriculum version and only when readiness is READY for it.
   *
   * @param mappingId the mapping a {@link ConceptResolution} named
   */
  ConceptFanInResult conceptFanIn(UUID mappingId);
}
