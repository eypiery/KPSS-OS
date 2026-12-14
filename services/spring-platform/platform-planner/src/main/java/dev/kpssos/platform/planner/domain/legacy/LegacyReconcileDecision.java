package dev.kpssos.platform.planner.domain.legacy;

import java.util.Objects;

/**
 * W8-D — bit-exact port of the per-task rule inlined in planner-api {@code PostgresPlannerRepository.reconcileTasks}
 * (WAVE8_EXECUTION_BRIEF §2 T10).
 *
 * <p>Only a {@code soru_cozumu} task with a non-null target is reconciled, with {@code total = counts.get(id) ?? 0}:
 * <ul>
 *   <li>{@code total >= target} and status is not {@code tamamlandi} -> {@link Outcome#COMPLETE}: status
 *       {@code tamamlandi}, {@code completed_at = NOW()} — whatever the current status ({@code bekliyor},
 *       {@code devredildi}, {@code iptal} or any legacy value), exactly as the legacy guard
 *       {@code status <> 'tamamlandi'};</li>
 *   <li>{@code total < target} and status is {@code tamamlandi} -> {@link Outcome#REVERT}: status {@code bekliyor},
 *       {@code completed_at = NULL};</li>
 *   <li>otherwise {@link Outcome#UNCHANGED}.</li>
 * </ul>
 * Every other task is {@link Outcome#NOT_RECONCILED} (never written).
 */
public final class LegacyReconcileDecision {

  private LegacyReconcileDecision() {}

  public enum Outcome {
    /** Not a {@code soru_cozumu} task with a target: legacy reads it and never writes it. */
    NOT_RECONCILED,
    /** {@code UPDATE ... SET status = 'tamamlandi', completed_at = NOW()}. */
    COMPLETE,
    /** {@code UPDATE ... SET status = 'bekliyor', completed_at = NULL}. */
    REVERT,
    /** Reconciled, no write. */
    UNCHANGED;

    /** Whether the row is written. */
    public boolean writes() {
      return this == COMPLETE || this == REVERT;
    }
  }

  /**
   * @param type the raw task type
   * @param targetQuestions nullable target
   * @param status the raw current status
   * @param progressTotal the question total legacy used ({@code counts.get(id) ?? 0})
   */
  public static Outcome decide(String type, Integer targetQuestions, String status, long progressTotal) {
    Objects.requireNonNull(type, "type");
    Objects.requireNonNull(status, "status");
    if (!LegacyCarryDecision.TYPE_SORU_COZUMU.equals(type) || targetQuestions == null) {
      return Outcome.NOT_RECONCILED;
    }
    boolean shouldComplete = progressTotal >= targetQuestions;
    boolean isComplete = LegacyCarryDecision.STATUS_TAMAMLANDI.equals(status);
    if (shouldComplete && !isComplete) {
      return Outcome.COMPLETE;
    }
    if (!shouldComplete && isComplete) {
      return Outcome.REVERT;
    }
    return Outcome.UNCHANGED;
  }

  /** The status the row holds after the outcome is applied to {@code currentStatus}. */
  public static String statusAfter(Outcome outcome, String currentStatus) {
    return switch (outcome) {
      case COMPLETE -> LegacyCarryDecision.STATUS_TAMAMLANDI;
      case REVERT -> LegacyCarryDecision.STATUS_BEKLIYOR;
      case NOT_RECONCILED, UNCHANGED -> currentStatus;
    };
  }
}
