package dev.kpssos.platform.planner.port;

import java.util.Objects;
import java.util.UUID;

/**
 * One legacy {@code tasks} row as served by {@code planner.get-planner-baseline} v1 ({@code PlannerBaselineTask},
 * WAVE8_EXECUTION_BRIEF §2 T6): every column RAW (free text included) plus the T19 digests and the row's {@code
 * rowSha256}. A topic key longer than 128 code points is carried only as {@code topicKeyOversize} (T2 / T19): exactly one
 * of {@code topicKey} / {@code topicKeyOversize} is non-null when the column is non-null; both are {@code null} iff the
 * column is SQL NULL. {@code type} / {@code status} are open codes of 0-32 code points (T22). No Preparation key (T8).
 *
 * @param taskId {@code tasks.id}
 * @param programDayId {@code tasks.program_day_id}
 * @param subjectKey {@code tasks.subject_key} raw (0-128 code points), or {@code null}
 * @param topicKey {@code tasks.topic_key} raw when at most 128 code points, else {@code null}
 * @param topicKeyOversize the digest of a topic key longer than 128 code points, else {@code null}
 * @param type {@code tasks.type}, raw and open
 * @param title {@code tasks.title}, raw
 * @param titleDigest its digest
 * @param targetQuestions {@code tasks.target_questions}, or {@code null} when SQL NULL
 * @param status {@code tasks.status}, raw and open
 * @param carriedFromTaskId {@code tasks.carried_from_task_id}, or {@code null}
 * @param carryCount {@code tasks.carry_count}, exact (a rest-day child has 0, C19)
 * @param sortOrder {@code tasks.sort_order}, exact
 * @param completedAt {@code tasks.completed_at} timestamp token, or {@code null}
 * @param cancelNote {@code tasks.cancel_note} raw, or {@code null} when SQL NULL
 * @param cancelNoteDigest its digest, {@code null} iff the column is SQL NULL
 * @param createdAt {@code tasks.created_at} timestamp token
 * @param updatedAt {@code tasks.updated_at} timestamp token
 * @param rowSha256 the row digest (T6, the {@code planner.row-digest.v1} rules)
 */
public record PlannerTaskRow(
    UUID taskId,
    UUID programDayId,
    String subjectKey,
    String topicKey,
    TextDigest topicKeyOversize,
    String type,
    String title,
    TextDigest titleDigest,
    Integer targetQuestions,
    String status,
    UUID carriedFromTaskId,
    int carryCount,
    int sortOrder,
    String completedAt,
    String cancelNote,
    TextDigest cancelNoteDigest,
    String createdAt,
    String updatedAt,
    String rowSha256) {

  public PlannerTaskRow {
    Objects.requireNonNull(taskId, "taskId");
    Objects.requireNonNull(programDayId, "programDayId");
    PlannerLegacyValues.optionalCode(subjectKey, PlannerLegacyValues.MAX_KEY_CODE_POINTS, "subjectKey");
    PlannerLegacyValues.optionalCode(topicKey, PlannerLegacyValues.MAX_KEY_CODE_POINTS, "topicKey");
    if (topicKey != null && topicKeyOversize != null) {
      throw new IllegalArgumentException("a topic key is either raw (<= 128 code points) or oversize, never both");
    }
    PlannerLegacyValues.requireCode(type, PlannerLegacyValues.MAX_CODE_CODE_POINTS, "type");
    Objects.requireNonNull(title, "title");
    Objects.requireNonNull(titleDigest, "titleDigest");
    PlannerLegacyValues.optionalSmallint(targetQuestions, "targetQuestions");
    PlannerLegacyValues.requireCode(status, PlannerLegacyValues.MAX_CODE_CODE_POINTS, "status");
    PlannerLegacyValues.requireSmallint(carryCount, "carryCount");
    PlannerLegacyValues.requireSmallint(sortOrder, "sortOrder");
    PlannerLegacyValues.optionalTimestampToken(completedAt, "completedAt");
    if ((cancelNote == null) != (cancelNoteDigest == null)) {
      throw new IllegalArgumentException("cancelNote and its digest are both present or both SQL NULL");
    }
    PlannerLegacyValues.requireTimestampToken(createdAt, "createdAt");
    PlannerLegacyValues.requireTimestampToken(updatedAt, "updatedAt");
    PlannerLegacyValues.requireSha256(rowSha256, "rowSha256");
  }

  /** True iff the legacy column {@code topic_key} is non-null (raw or oversize). */
  public boolean hasTopicKey() {
    return topicKey != null || topicKeyOversize != null;
  }
}
