package dev.kpssos.platform.learning.domain.legacy;

import java.util.Objects;

/**
 * W7-D1 — the wrong-answer counter progress-api {@code recordReview} applies after a review of a {@code yanlis} item
 * ({@code postgres-progress-repository.ts} step 3, and its TS twin in {@code in-memory-progress-repository.ts};
 * WAVE7_EXECUTION_BRIEF §2 T10):
 *
 * <pre>
 * if ref_type = 'yanlis' AND wrong_answer_id IS NOT NULL:
 *   hatirladim → consecutive_correct = consecutive_correct + 1,
 *                status = CASE WHEN consecutive_correct + 1 &gt;= 2 THEN 'cozuldu' ELSE status END
 *   unuttum    → consecutive_correct = 0, status = 'acik'
 *   otherwise  → no update (kismen, and every unknown raw result)
 * </pre>
 *
 * Raw legacy values are kept exactly (T22: an unknown {@code status} survives a {@code hatirladim} below 2). The SQL
 * assigns the {@code integer} sum to the {@code SMALLINT} column, so {@code 32767 + 1} fails with "smallint out of range"
 * and the legacy review transaction rolls back; the port throws {@link SmallintOverflow} there (the in-memory twin would
 * store 32768, so that one case is pinned by {@code WrongAnswerResolutionTest}, not by the corpus).
 */
public final class WrongAnswerResolution {

  public static final String STATUS_ACIK = "acik";
  public static final String STATUS_COZULDU = "cozuldu";

  private static final int SMALLINT_MAX = 32767;

  private WrongAnswerResolution() {}

  /** The two wrong-answer columns the review touches. */
  public record WrongAnswerState(int consecutiveCorrect, String status) {
    public WrongAnswerState {
      Objects.requireNonNull(status, "status");
    }
  }

  /** The state after the review and whether the legacy UPDATE ran (it also bumps {@code updated_at}). */
  public record Outcome(boolean updated, WrongAnswerState state) {
    public Outcome {
      Objects.requireNonNull(state, "state");
    }
  }

  /** The legacy write would fail ("smallint out of range") and roll the review back. */
  public static final class SmallintOverflow extends IllegalStateException {
    SmallintOverflow() {
      super("consecutive_correct + 1 is outside the SMALLINT range: the legacy review transaction rolls back");
    }
  }

  /** {@code item.refType === "yanlis" && item.wrongAnswerId}. */
  public static boolean applies(String refType, boolean linkedToWrongAnswer) {
    return "yanlis".equals(refType) && linkedToWrongAnswer;
  }

  /** The wrong answer's state after a review of an SR item with {@code refType} / link, with raw {@code result}. */
  public static Outcome afterReview(String refType, boolean linkedToWrongAnswer, WrongAnswerState before, String result) {
    Objects.requireNonNull(refType, "refType");
    Objects.requireNonNull(before, "before");
    Objects.requireNonNull(result, "result");
    if (!applies(refType, linkedToWrongAnswer)) return new Outcome(false, before);
    if (LegacySrLadder.RESULT_HATIRLADIM.equals(result)) {
      int next = before.consecutiveCorrect() + 1;
      if (next > SMALLINT_MAX) throw new SmallintOverflow();
      return new Outcome(true, new WrongAnswerState(next, next >= 2 ? STATUS_COZULDU : before.status()));
    }
    if (LegacySrLadder.RESULT_UNUTTUM.equals(result)) {
      return new Outcome(true, new WrongAnswerState(0, STATUS_ACIK));
    }
    return new Outcome(false, before);
  }
}
