package dev.kpssos.platform.learning.domain.sr;

/** W7-D2 — what one {@link SrMergeAudit} records for its {@code (user, concept)}. */
public enum SrMergeOutcome {
  ACTIVE,
  GRADUATED,
  HISTORICAL_ONLY,
  /** The concept has contributors, but every one is {@code UNREPRESENTABLE}: no state is written. */
  NO_STATE;

  public static SrMergeOutcome of(ScheduleStatus status) {
    return switch (status) {
      case ACTIVE -> ACTIVE;
      case GRADUATED -> GRADUATED;
      case HISTORICAL_ONLY -> HISTORICAL_ONLY;
    };
  }
}
