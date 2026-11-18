package dev.kpssos.platform.learning.domain.mapping;

import java.util.Objects;
import java.util.UUID;

/**
 * W7-D2 — one topic-keyed legacy row as the re-key planner reads it: {@code legacyRef} is the row's legacy identity
 * (the row id; for {@code user_topic_progress}, whose key is {@code (user_id, topic_id)}, the topic key),
 * {@code subjectId} the raw subject column where the table has one (else {@code null}), {@code topicKey} the raw
 * {@code topic_id}.
 */
public record LegacyTopicRow(UUID userId, String legacyRef, String subjectId, String topicKey) {

  public LegacyTopicRow {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(legacyRef, "legacyRef");
  }
}
