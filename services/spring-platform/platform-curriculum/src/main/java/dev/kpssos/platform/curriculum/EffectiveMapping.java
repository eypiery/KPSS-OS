package dev.kpssos.platform.curriculum;

import java.time.Instant;
import java.util.UUID;

/**
 * The SEAL of a mapping artifact: the one-way, append-only record that makes it the EFFECTIVE mapping
 * of its {@code curriculum_version_id}. It carries the validation evidence — which catalog the concept
 * ids were validated against ({@code catalogLabel}) and the counts that were validated. At most one
 * exists per curriculum version, forever; once it exists the artifact is frozen and the version accepts
 * no other mapping (a correction is a NEW CurriculumVersion).
 */
public record EffectiveMapping(
    UUID mappingId,
    UUID curriculumVersionId,
    Instant sealedAt,
    UUID sealedBy,
    String catalogLabel,
    int totalTopicCount,
    int mappedTopicCount,
    int needsConceptTopicCount,
    int linkCount) {

  private static final UUID NIL = new UUID(0L, 0L);

  public EffectiveMapping {
    if (mappingId == null) throw new IllegalArgumentException("mappingId is required");
    if (curriculumVersionId == null) throw new IllegalArgumentException("curriculumVersionId is required");
    if (sealedAt == null) throw new IllegalArgumentException("sealedAt is required");
    if (sealedBy == null || NIL.equals(sealedBy)) throw new IllegalArgumentException("sealedBy is required");
    if (catalogLabel == null || catalogLabel.isBlank()) throw new IllegalArgumentException("catalogLabel is required");
    if (totalTopicCount < 0 || mappedTopicCount < 0 || needsConceptTopicCount < 0 || linkCount < 0) {
      throw new IllegalArgumentException("counts must not be negative");
    }
    if (mappedTopicCount + needsConceptTopicCount != totalTopicCount) {
      throw new IllegalArgumentException("a sealed mapping has no ambiguous topics: mapped + needs_concept must equal total");
    }
    if (linkCount < mappedTopicCount) {
      throw new IllegalArgumentException("every mapped topic carries at least one link");
    }
  }
}
