package dev.kpssos.platform.learning.domain.sr;

import dev.kpssos.platform.learning.domain.mapping.LegacySrRef;
import java.util.Objects;
import java.util.UUID;

/**
 * W7-D2 — one legacy {@code sr_items} row in canonical mirror form (WAVE7_EXECUTION_BRIEF §2 T19, T22), as the SR merge
 * and the re-key planner read it.
 *
 * <p>{@code refType} and {@code status} are the raw legacy strings (open, empty allowed); {@code topicId} is the raw
 * {@code sr_items.topic_id} (nullable); {@code wrongAnswerId} the raw {@code wrong_answer_id} text (nullable);
 * {@code currentStep} and {@code lapseCount} the raw SMALLINT values (no ladder or range assumed);
 * {@code nextReviewDate} the T22 date token ({@code YYYY-MM-DD} or {@code "UNREPRESENTABLE"}).
 */
public record LegacySrItem(
    UUID userId,
    String reviewItemId,
    String refType,
    String topicId,
    String wrongAnswerId,
    int currentStep,
    String nextReviewDate,
    String status,
    int lapseCount) {

  public LegacySrItem {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(reviewItemId, "reviewItemId");
    Objects.requireNonNull(refType, "refType");
    Objects.requireNonNull(status, "status");
  }

  /** The topic-routing columns the re-key planner reads. */
  public LegacySrRef topicRef() {
    return new LegacySrRef(userId, reviewItemId, refType, topicId, wrongAnswerId);
  }
}
