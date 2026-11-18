package dev.kpssos.platform.learning.domain.glk;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * W7-D1 — one legacy {@code user_topic_progress} row of the learner (mirror) with its concept resolution, the input of
 * {@link GlkBaselineRule}.
 *
 * @param legacyTopicKey the raw legacy {@code topic_id} (canonical key or a pre-normalisation Core UUID text)
 * @param curriculumTopicId the resolved {@code curriculum_topic_id}, or {@code null} when the reference did not resolve
 * @param outcome the concept-resolution outcome
 * @param conceptIds the resolution's concept ids (meaningful for {@link GlkTopicOutcome#MAPPED} only)
 * @param masteryScore the legacy {@code mastery_score} (SMALLINT; no CHECK range assumed, T22 b)
 * @param masteryComputed {@code mastery_calculated_at IS NOT NULL}
 */
public record GlkTopicInput(
    String legacyTopicKey,
    UUID curriculumTopicId,
    GlkTopicOutcome outcome,
    List<UUID> conceptIds,
    int masteryScore,
    boolean masteryComputed) {

  public GlkTopicInput {
    Objects.requireNonNull(legacyTopicKey, "legacyTopicKey");
    Objects.requireNonNull(outcome, "outcome");
    Objects.requireNonNull(conceptIds, "conceptIds");
    for (UUID id : conceptIds) Objects.requireNonNull(id, "conceptIds element");
    conceptIds = List.copyOf(conceptIds);
  }
}
