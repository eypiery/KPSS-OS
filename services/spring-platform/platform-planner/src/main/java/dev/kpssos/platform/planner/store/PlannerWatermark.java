package dev.kpssos.platform.planner.store;

/**
 * A learner's two per-stream positions, read in the SAME {@code REPEATABLE READ READ ONLY} snapshot as the learner's
 * baseline rows (WAVE8_EXECUTION_BRIEF §2 T2 item 6, T6). There is no global sequence: positions are per learner, per
 * stream, and 0 when the learner has no row on a stream yet. The Spring shadow consumes ONLY {@code plannerFactStream}
 * (T4), so its cursor base is that position; {@code plannerStream} is provenance.
 *
 * @param plannerStream {@code planner_stream.last_sequence} (0 when absent)
 * @param plannerFactStream {@code planner_fact_stream.last_sequence} (0 when absent)
 */
public record PlannerWatermark(long plannerStream, long plannerFactStream) {

  public PlannerWatermark {
    if (plannerStream < 0 || plannerFactStream < 0) {
      throw new IllegalArgumentException("a stream position is never negative");
    }
  }

  /** The canonical JSON form stored in {@code planner_backfill_checkpoint.watermark} (V020 CHECK: exactly these keys). */
  public String toJson() {
    return "{\"plannerStream\":" + plannerStream + ",\"plannerFactStream\":" + plannerFactStream + "}";
  }
}
