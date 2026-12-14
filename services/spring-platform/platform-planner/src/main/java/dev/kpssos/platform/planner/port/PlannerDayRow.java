package dev.kpssos.platform.planner.port;

import java.util.Objects;
import java.util.UUID;

/**
 * One legacy {@code program_days} row as served by {@code planner.get-planner-baseline} v1 ({@code PlannerBaselineProgramDay},
 * WAVE8_EXECUTION_BRIEF §2 T6): every column RAW (free text included — the response is not an outbox envelope) plus the
 * T19 digests and the row's {@code rowSha256}. Lossless (T22): {@code dayNumber} is any SMALLINT (no 1..82 assumption,
 * C4), {@code phase} an open code of 0-32 code points, dates are T22 tokens. No Preparation key (T8).
 *
 * @param programDayId {@code program_days.id}
 * @param dayDate {@code program_days.date} as a T22 date token
 * @param dayNumber {@code program_days.day_number}, exact
 * @param phase {@code program_days.phase}, raw and open
 * @param isBuffer {@code program_days.is_buffer}
 * @param isExamDay {@code program_days.is_exam_day}
 * @param isRestDay {@code program_days.is_rest_day}
 * @param note {@code program_days.note} raw, or {@code null} when SQL NULL
 * @param noteDigest its digest, {@code null} iff the column is SQL NULL
 * @param editNote {@code program_days.edit_note} raw, or {@code null} when SQL NULL
 * @param editNoteDigest its digest, {@code null} iff the column is SQL NULL
 * @param editedAt {@code program_days.edited_at} timestamp token, or {@code null}
 * @param closedAt {@code program_days.closed_at} timestamp token, or {@code null}; non-null iff the day is sealed (T7)
 * @param createdAt {@code program_days.created_at} timestamp token
 * @param updatedAt {@code program_days.updated_at} timestamp token
 * @param rowSha256 the row digest (T6, the {@code planner.row-digest.v1} rules)
 */
public record PlannerDayRow(
    UUID programDayId,
    String dayDate,
    int dayNumber,
    String phase,
    boolean isBuffer,
    boolean isExamDay,
    boolean isRestDay,
    String note,
    TextDigest noteDigest,
    String editNote,
    TextDigest editNoteDigest,
    String editedAt,
    String closedAt,
    String createdAt,
    String updatedAt,
    String rowSha256) {

  public PlannerDayRow {
    Objects.requireNonNull(programDayId, "programDayId");
    PlannerLegacyValues.requireDateToken(dayDate, "dayDate");
    PlannerLegacyValues.requireSmallint(dayNumber, "dayNumber");
    PlannerLegacyValues.requireCode(phase, PlannerLegacyValues.MAX_CODE_CODE_POINTS, "phase");
    if ((note == null) != (noteDigest == null)) {
      throw new IllegalArgumentException("note and its digest are both present or both SQL NULL");
    }
    if ((editNote == null) != (editNoteDigest == null)) {
      throw new IllegalArgumentException("editNote and its digest are both present or both SQL NULL");
    }
    PlannerLegacyValues.optionalTimestampToken(editedAt, "editedAt");
    PlannerLegacyValues.optionalTimestampToken(closedAt, "closedAt");
    PlannerLegacyValues.requireTimestampToken(createdAt, "createdAt");
    PlannerLegacyValues.requireTimestampToken(updatedAt, "updatedAt");
    PlannerLegacyValues.requireSha256(rowSha256, "rowSha256");
  }

  /** True iff the legacy day is sealed ({@code closed_at} non-null, T7). */
  public boolean sealed() {
    return closedAt != null;
  }
}
