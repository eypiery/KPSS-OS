package dev.kpssos.platform.assessment.domain.scoring;

import java.math.BigDecimal;

/**
 * The deterministic net-scoring rule of an Assessment result section (Wave 9 W9-D; WAVE9_EXECUTION_BRIEF T6, D-W9-1).
 *
 * <p>{@code net = correct − wrong / wrongAnswersPerDeduction}; a blank answer counts 0. The value is a {@link
 * BigDecimal} at scale {@code netScale} (2), computed EXACTLY: no rounding mode is ever applied. With the KPSS v1 policy
 * ({@code wrongAnswersPerDeduction = 4}) every net is a multiple of 0.25 and always exact. A divisor whose quotient is
 * not representable at scale 2 (e.g. 3 with one wrong answer) is refused with {@link ArithmeticException} instead of
 * being rounded — the legacy rule never rounds either.
 *
 * <p>The parameters come from Exam Catalog's immutable {@code ExamScoringPolicy} (the composition maps them); this
 * domain type never hardcodes a policy. The result must fit the legacy {@code NUMERIC(5,2)} column ({@code |net| ≤
 * 999.99}). Pure: no I/O, no clock, no LLM (§AI17).
 */
public record ScoringRule(int wrongAnswersPerDeduction, int netScale) {

  /** The only supported scale (the legacy {@code NUMERIC(5,2)} net). */
  public static final int NET_SCALE = 2;

  /** {@code NUMERIC(5,2)} upper bound of the absolute net. */
  public static final BigDecimal MAX_ABS_NET = new BigDecimal("999.99");

  public ScoringRule {
    if (wrongAnswersPerDeduction < 1) {
      throw new IllegalArgumentException("wrongAnswersPerDeduction must be >= 1");
    }
    if (netScale != NET_SCALE) {
      throw new IllegalArgumentException("netScale must be " + NET_SCALE);
    }
  }

  /** The {@code NET_WRONG_PENALTY} rule with the given divisor and scale (the policy's values). */
  public static ScoringRule netWrongPenalty(int wrongAnswersPerDeduction, int netScale) {
    return new ScoringRule(wrongAnswersPerDeduction, netScale);
  }

  /**
   * @return {@code correct − wrong / wrongAnswersPerDeduction} at scale 2, exact
   * @throws IllegalArgumentException for a negative count
   * @throws ArithmeticException if the net is not exact at scale 2 or exceeds {@code NUMERIC(5,2)}
   */
  public BigDecimal net(int correct, int wrong) {
    if (correct < 0 || wrong < 0) {
      throw new IllegalArgumentException("counts must not be negative");
    }
    BigDecimal deduction;
    try {
      deduction = BigDecimal.valueOf(wrong).divide(BigDecimal.valueOf(wrongAnswersPerDeduction));
    } catch (ArithmeticException nonTerminating) {
      throw new ArithmeticException("net is not exact at scale " + netScale);
    }
    BigDecimal net;
    try {
      net = BigDecimal.valueOf(correct).subtract(deduction).setScale(netScale);
    } catch (ArithmeticException rounding) {
      throw new ArithmeticException("net is not exact at scale " + netScale);
    }
    if (net.abs().compareTo(MAX_ABS_NET) > 0) {
      throw new ArithmeticException("net exceeds NUMERIC(5,2)");
    }
    return net;
  }

  /** Same as {@link #net(int, int)}; {@code blank} is validated and then ignored (it never changes the net). */
  public BigDecimal net(int correct, int wrong, int blank) {
    if (blank < 0) {
      throw new IllegalArgumentException("counts must not be negative");
    }
    return net(correct, wrong);
  }
}
