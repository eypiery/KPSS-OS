package dev.kpssos.platform.curriculum;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * The Topic -> Concept mapping persistence port. Every implementation owns the {@code
 * curriculum_registry} schema exclusively — no cross-domain table, no cross-domain FK, no Concept table
 * (there is none in this context), no Knowledge Engine access (§M28). {@code concept_id} values are
 * stored and returned as plain ids and are never dereferenced here.
 *
 * <p>The port has NO update and NO delete: every operation is an append. There is no "latest mapping"
 * accessor — only lookups by an EXPLICIT curriculum version or artifact id.
 */
public interface TopicConceptMappingRepository {

  Optional<TopicConceptMapping> findMapping(UUID mappingId);

  /** Review records of an artifact, oldest first. */
  List<MappingReview> findReviews(UUID mappingId);

  /** The seal of the version's EFFECTIVE mapping, if the version has one (at most one can ever exist). */
  Optional<EffectiveMapping> findEffective(UUID curriculumVersionId);

  /** Resolves a topic against the EFFECTIVE mapping of the given version only. */
  TopicConceptResolution resolve(UUID curriculumVersionId, UUID curriculumTopicId);

  /**
   * Persists a NEW artifact (header + every entry + every link) in ONE transaction.
   *
   * <p>The database independently refuses an artifact for a version that already has an effective
   * mapping, and any entry whose topic is not part of that version.
   */
  void submit(TopicConceptMapping mapping);

  /** Appends one review record. The database refuses it once the artifact is sealed. */
  void appendReview(MappingReview review);

  /**
   * Appends the seal. The database gate re-derives the artifact counts and refuses the seal unless the
   * artifact is complete, has no ambiguous topic, every mapped topic has a link, a human approved it
   * (and none rejected it), and every human-resolved topic has a recorded decision.
   */
  void seal(EffectiveMapping seal);
}
