package dev.kpssos.platform.learning.port;

/**
 * A learner's three per-stream positions, read in the SAME {@code REPEATABLE READ READ ONLY} snapshot as the learner's
 * baseline rows (WAVE7_EXECUTION_BRIEF §1 C5, §2 T6). There is no global sequence: positions are per learner, per
 * stream, and 0 when the learner has no row on a stream yet. The Spring shadow consumes ONLY {@code
 * learningFactStream} (T4), so its cursor base is that position; the other two are provenance.
 *
 * @param studySessionStream {@code study_session_stream.last_sequence} (0 when absent)
 * @param reviewItemStream {@code review_item_stream.last_sequence} (0 when absent)
 * @param learningFactStream {@code learning_fact_stream.last_sequence} (0 when absent)
 */
public record StreamWatermark(long studySessionStream, long reviewItemStream, long learningFactStream) {

  public StreamWatermark {
    if (studySessionStream < 0 || reviewItemStream < 0 || learningFactStream < 0) {
      throw new IllegalArgumentException("a stream position is never negative");
    }
  }

  /** The canonical JSON form stored in {@code learning_backfill_checkpoint.watermark} (V019 CHECK: exactly these keys). */
  public String toJson() {
    return "{\"studySessionStream\":" + studySessionStream + ",\"reviewItemStream\":" + reviewItemStream
        + ",\"learningFactStream\":" + learningFactStream + "}";
  }
}
