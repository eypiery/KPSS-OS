package dev.kpssos.platform.learning.domain.legacy;

import java.util.Objects;

/**
 * W7-D1 — bit-exact Java port of progress-api's {@code calculateMasteryScore} ({@code
 * services/progress-api/src/domain/mastery-calculator.ts}; WAVE7_EXECUTION_BRIEF §2 T10, §1 C7):
 *
 * <pre>score = Math.round(ws * accuracy + wr * srLevel + wd * (exam ?? 0))</pre>
 *
 * with {@code (ws, wr, wd) = (0.5, 0.3, 0.2)} when the exam component is present and {@code (0.625, 0.375, 0)} when it is
 * {@code null} (the cron always passes {@code null}). The double products and sums are evaluated in the same order as the
 * JS expression (IEEE 754 binary64 on both sides), and {@link Math#round(double)} is JS {@code Math.round}'s
 * floor(x + 0.5) — half-up for the non-negative inputs the legacy produces (the W0 {@code .5} cases pin it). Pinned by the
 * W0 fixture (15 cases) and 500 seeded corpus inputs.
 */
public final class LegacyMasteryModel {

  /** The weights used with an exam component. */
  public static final MasteryWeights WEIGHTS_WITH_EXAM = new MasteryWeights(0.5, 0.3, 0.2);

  /** The weights used without one ({@code examNormPerf === null}). */
  public static final MasteryWeights WEIGHTS_WITHOUT_EXAM = new MasteryWeights(0.625, 0.375, 0);

  private LegacyMasteryModel() {}

  /** {@code weights}. */
  public record MasteryWeights(double ws, double wr, double wd) {}

  /** {@code MasteryComponentsDto}: the inputs and the weights used; {@code exam} is null when absent. */
  public record MasteryComponents(double accuracy, double srLevel, Double exam, MasteryWeights weights) {
    public MasteryComponents {
      Objects.requireNonNull(weights, "weights");
    }
  }

  /** {@code MasteryCalculationResult}. */
  public record MasteryResult(long score, MasteryComponents components) {
    public MasteryResult {
      Objects.requireNonNull(components, "components");
    }
  }

  /** {@code calculateMasteryScore({ last50AccuracyPct, srLevelScore, examNormPerf })}. */
  public static MasteryResult calculate(double last50AccuracyPct, double srLevelScore, Double examNormPerf) {
    MasteryWeights weights = examNormPerf == null ? WEIGHTS_WITHOUT_EXAM : WEIGHTS_WITH_EXAM;
    double exam = examNormPerf == null ? 0 : examNormPerf;
    double score = weights.ws() * last50AccuracyPct + weights.wr() * srLevelScore + weights.wd() * exam;
    return new MasteryResult(
        Math.round(score), new MasteryComponents(last50AccuracyPct, srLevelScore, examNormPerf, weights));
  }
}
