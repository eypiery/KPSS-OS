package dev.kpssos.platform.curriculum;

import java.util.UUID;

/**
 * The Curriculum-owned lookup seam future consumers (Learning, M19 / M20 — a later wave) will use to
 * resolve a topic to its concepts. Nothing consumes it yet, and it reads NO Learning-owned data.
 *
 * <p>Rules: BOTH ids are required — there is no "current" or "latest" mapping to fall back on, so a
 * Preparation resolves against the {@code curriculum_version_id} it PINS and no other. Only an
 * EFFECTIVE (sealed) mapping is ever served; a draft artifact is invisible here.
 */
public interface TopicConceptMappingLookup {

  /** @throws IllegalArgumentException if either id is null — there is no implicit version */
  TopicConceptResolution resolve(UUID curriculumVersionId, UUID curriculumTopicId);
}
