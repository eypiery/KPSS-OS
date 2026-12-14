package dev.kpssos.platform.planner.domain.digest;

import dev.kpssos.platform.planner.port.TextDigest;
import java.util.Objects;

/**
 * W8-D — the canonical ROW STATE of one legacy {@code tasks} row (WAVE8 §2 T6; golden {@code planner.row-digest.v1}
 * {@code taskRowState}; TS {@code PlannerTaskRowState}).
 *
 * <p>{@code subjectKey} raw; the raw {@code topic_key} in its T2 form ({@link TopicKeyForm}: inline when at most 128
 * code points, else {@code topicKey = null} plus {@code topicKeyOversize}); {@code type} / {@code status} raw open
 * strings; {@code title} / {@code cancelNote} as {@link TextDigest}; {@code targetQuestions}, {@code carryCount},
 * {@code sortOrder} raw SMALLINT values. Immutable.
 */
public record TaskRowState(
    String userId,
    String taskId,
    String programDayId,
    String subjectKey,
    String topicKey,
    TextDigest topicKeyOversize,
    String type,
    TextDigest title,
    Integer targetQuestions,
    String status,
    String carriedFromTaskId,
    int carryCount,
    int sortOrder,
    String completedAt,
    TextDigest cancelNote,
    String createdAt,
    String updatedAt) {

  public TaskRowState {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(taskId, "taskId");
    Objects.requireNonNull(programDayId, "programDayId");
    if (topicKey != null && topicKeyOversize != null) {
      throw new IllegalArgumentException("topicKey and topicKeyOversize are mutually exclusive");
    }
    if (topicKey != null && PlannerRowDigest.codePointLength(topicKey) > PlannerRowDigest.TOPIC_KEY_MAX_LENGTH) {
      throw new IllegalArgumentException("an inline topicKey is at most " + PlannerRowDigest.TOPIC_KEY_MAX_LENGTH
          + " code points; a longer key travels as topicKeyOversize");
    }
    Objects.requireNonNull(type, "type");
    Objects.requireNonNull(title, "title");
    if (targetQuestions != null) {
      PlannerRowDigest.requireSmallint(targetQuestions, "targetQuestions");
    }
    Objects.requireNonNull(status, "status");
    PlannerRowDigest.requireSmallint(carryCount, "carryCount");
    PlannerRowDigest.requireSmallint(sortOrder, "sortOrder");
    LegacyTokens.requireTimestampOrNull(completedAt, "completedAt");
    LegacyTokens.requireTimestamp(createdAt, "createdAt");
    LegacyTokens.requireTimestamp(updatedAt, "updatedAt");
  }

  /** This row's {@code rowSha256}. */
  public String rowSha256() {
    return PlannerRowDigest.taskRowSha256(this);
  }
}
