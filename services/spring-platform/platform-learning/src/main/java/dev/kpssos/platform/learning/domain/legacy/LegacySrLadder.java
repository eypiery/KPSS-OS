package dev.kpssos.platform.learning.domain.legacy;

import java.util.List;
import java.util.Objects;

/**
 * W7-D1 — bit-exact Java port of progress-api's fixed SR ladder 1 → 3 → 7 → 14 → 30 ({@code
 * services/progress-api/src/domain/sr-ladder.ts}: {@code transitionSrItem}, {@code srStepToLevelScore}, {@code
 * addDaysToDate}; WAVE7_EXECUTION_BRIEF §2 T10, D-W7-7).
 *
 * <ul>
 *   <li>{@code unuttum} → step 1, today + 1 day, {@code aktif}, lapse + 1;
 *   <li>{@code kismen} → the SAME raw step, today + 2 days, {@code aktif};
 *   <li>any other result (documented {@code hatirladim}, and — exactly as the TS — every unknown raw {@code LegacyCode24}
 *       value, T22 d): step 30 → {@code kalici} with due = today (the raw string, never parsed); otherwise the next rung
 *       ({@code indexOf} = −1 for an off-ladder step, so it lands on rung 1) and today + the new step's days.
 * </ul>
 *
 * Dates are UTC calendar strings handled by {@link LegacyJsDate}; an unparseable {@code today} throws wherever the TS
 * throws (only when days are added). Pinned by the W0 fixture (28 cases) and the W7-D1 differential corpus.
 */
public final class LegacySrLadder {

  /** The ladder ({@code STEP_LADDER}). */
  public static final List<Integer> STEP_LADDER = List.of(1, 3, 7, 14, 30);

  public static final String RESULT_UNUTTUM = "unuttum";
  public static final String RESULT_KISMEN = "kismen";
  public static final String RESULT_HATIRLADIM = "hatirladim";
  public static final String STATUS_AKTIF = "aktif";
  public static final String STATUS_KALICI = "kalici";

  private LegacySrLadder() {}

  /** One transition's outcome ({@code SrTransition}). */
  public record SrTransition(int stepAfter, String nextReviewDate, String statusAfter, int lapseCountDelta) {
    public SrTransition {
      Objects.requireNonNull(nextReviewDate, "nextReviewDate");
      Objects.requireNonNull(statusAfter, "statusAfter");
    }
  }

  /** {@code transitionSrItem({ currentStep, today, result })}. */
  public static SrTransition transition(int currentStep, String today, String result) {
    Objects.requireNonNull(today, "today");
    Objects.requireNonNull(result, "result");
    if (RESULT_UNUTTUM.equals(result)) {
      return new SrTransition(1, addDaysToDate(today, 1), STATUS_AKTIF, 1);
    }
    if (RESULT_KISMEN.equals(result)) {
      return new SrTransition(currentStep, addDaysToDate(today, 2), STATUS_AKTIF, 0);
    }
    if (currentStep == 30) {
      return new SrTransition(30, today, STATUS_KALICI, 0);
    }
    int stepAfter = nextRung(currentStep);
    return new SrTransition(stepAfter, addDaysToDate(today, stepAfter), STATUS_AKTIF, 0);
  }

  /** {@code srStepToLevelScore(step, status)}: {@code kalici} → 100, else (ladder index + 1) × 20 (off-ladder → 0). */
  public static int levelScore(int step, String status) {
    Objects.requireNonNull(status, "status");
    if (STATUS_KALICI.equals(status)) return 100;
    return (STEP_LADDER.indexOf(step) + 1) * 20;
  }

  /** {@code addDaysToDate(dateStr, days)}. */
  public static String addDaysToDate(String dateStr, int days) {
    return LegacyJsDate.addDays(dateStr, days);
  }

  private static int nextRung(int step) {
    int index = STEP_LADDER.indexOf(step);
    return STEP_LADDER.get(Math.min(index + 1, STEP_LADDER.size() - 1));
  }
}
