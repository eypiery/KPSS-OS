package dev.kpssos.platform.learning.domain.sr;

/** W7-D2 — {@code global_sr_state.schedule_status} (WAVE7_EXECUTION_BRIEF §2 T2 item 4; D-W7-9). */
public enum ScheduleStatus {
  /** At least one representable {@code aktif} contributor: one live clock anchored at the earliest due date. */
  ACTIVE,
  /** Only {@code kalici} contributors (plus historical ones): learned state kept, step 30, no due date. */
  GRADUATED,
  /** Only {@code donduruldu} contributors: no clock, no step, no due date. */
  HISTORICAL_ONLY
}
