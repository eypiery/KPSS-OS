package dev.kpssos.platform.learning.domain.sr;

import java.util.Objects;
import java.util.UUID;

/**
 * W7-D2 — the topic reference of one legacy {@code wrong_answers} row: the only route from a {@code yanlis} SR item to a
 * concept (WAVE7_EXECUTION_BRIEF C10, §4 W7-D2 "yanlis contributors resolved through the wrong answer's topic").
 * {@code subjectId} and {@code topicId} are the raw {@code VARCHAR(128)} values.
 */
public record LegacyWrongAnswerTopic(UUID userId, String wrongAnswerId, String subjectId, String topicId) {

  public LegacyWrongAnswerTopic {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(wrongAnswerId, "wrongAnswerId");
  }
}
