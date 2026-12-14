package dev.kpssos.platform.assessment.domain.trend;

import java.util.Collection;

/**
 * The v1 trend-input rule (Wave 9 W9-D; WAVE9_EXECUTION_BRIEF D-W9-10, C9): the exact semantics of the legacy exams-api
 * {@code getCronTrendInputs}, applied by W9-R's {@code TrendInputProjection} over stored results.
 *
 * <ul>
 *   <li>only {@code type = 'genel_deneme'} results count;
 *   <li>per subject, rows ordered by {@code date DESC, createdAt DESC}; the newest three are taken;
 *   <li>a subject with exactly or more than three rows yields {@code lastThreeNetsChronological = [3rd, 2nd, 1st]} and
 *       {@code latestExamId} = the newest exam; fewer than three rows → nothing;
 *   <li>the legacy order has no tie-break beyond {@code created_at}: when two rows with equal {@code (date, createdAt)}
 *       decide the selection or its order (both inside the newest three, or one at rank 3 and one beyond), the subject is
 *       {@code AMBIGUOUS}.
 * </ul>
 *
 * Pure; deterministic for any input order.
 */
public interface TrendRuleV1 {

  /** The legacy type the rule reads. */
  String GENEL_DENEME = "genel_deneme";

  /**
   * Evaluates the rule over one learner's candidates.
   *
   * @throws IllegalArgumentException if the same (exam, subject) pair appears twice
   */
  TrendEvaluation evaluate(Collection<TrendCandidate> candidates);

  /** The pure v1 rule. */
  static TrendRuleV1 standard() {
    return LegacyLastThreeTrendRule.INSTANCE;
  }
}
