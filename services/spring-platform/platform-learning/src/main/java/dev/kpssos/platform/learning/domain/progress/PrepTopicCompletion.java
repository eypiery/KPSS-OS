package dev.kpssos.platform.learning.domain.progress;

import java.util.Objects;
import java.util.UUID;

/**
 * W7-D1 — one topic-level completion row ({@code preparation_progress}): a curriculum topic for which the learner has a
 * legacy {@code user_topic_progress} row, with its {@code is_completed}.
 */
public record PrepTopicCompletion(UUID curriculumTopicId, boolean isCompleted) {

  public PrepTopicCompletion {
    Objects.requireNonNull(curriculumTopicId, "curriculumTopicId");
  }
}
