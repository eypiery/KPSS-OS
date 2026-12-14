package dev.kpssos.platform.planner.domain.digest;

import dev.kpssos.platform.planner.port.TextDigest;
import java.util.Objects;

/**
 * W8-D — the canonical ROW STATE of one legacy {@code program_days} row (WAVE8 §2 T6; golden
 * {@code planner.row-digest.v1} {@code programDayRowState}; TS {@code PlannerProgramDayRowState}).
 *
 * <p>Every legacy column in its T22 form, the learner's {@code userId} included, free text as a {@link TextDigest}.
 * {@code dayNumber} is the raw SMALLINT (no 1..82 bound, T2); {@code phase} is the raw open string. Immutable.
 */
public record ProgramDayRowState(
    String userId,
    String programDayId,
    String dayDate,
    int dayNumber,
    String phase,
    boolean isBuffer,
    boolean isExamDay,
    boolean isRestDay,
    TextDigest note,
    TextDigest editNote,
    String editedAt,
    String closedAt,
    String createdAt,
    String updatedAt) {

  public ProgramDayRowState {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(programDayId, "programDayId");
    LegacyTokens.requireDate(dayDate, "dayDate");
    PlannerRowDigest.requireSmallint(dayNumber, "dayNumber");
    Objects.requireNonNull(phase, "phase");
    LegacyTokens.requireTimestampOrNull(editedAt, "editedAt");
    LegacyTokens.requireTimestampOrNull(closedAt, "closedAt");
    LegacyTokens.requireTimestamp(createdAt, "createdAt");
    LegacyTokens.requireTimestamp(updatedAt, "updatedAt");
  }

  /** This row's {@code rowSha256}. */
  public String rowSha256() {
    return PlannerRowDigest.programDayRowSha256(this);
  }
}
