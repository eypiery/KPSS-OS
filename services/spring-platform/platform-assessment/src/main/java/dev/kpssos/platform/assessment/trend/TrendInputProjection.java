package dev.kpssos.platform.assessment.trend;

import dev.kpssos.platform.assessment.domain.trend.TrendCandidate;
import dev.kpssos.platform.assessment.domain.trend.TrendEvaluation;
import dev.kpssos.platform.assessment.domain.trend.TrendRuleV1;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * W9-R — shadow trend-input projection (WAVE9_EXECUTION_BRIEF §2 D-W9-10, §4 W9-R): applies W9-D's pure {@link
 * TrendRuleV1} over stored Assessment results, reproducing the exact semantics of legacy {@code getCronTrendInputs}
 * ({@code type = 'genel_deneme'}, per subject, {@code date DESC, createdAt DESC}, newest 3 chronological nets + {@code
 * latestExamId}, emitted only when ≥ 3 rows exist; same-{@code (date, createdAt)} tie inside or touching ranks 1..3 →
 * {@code AMBIGUOUS}, never emitted as determined).
 */
public final class TrendInputProjection {

  private final TrendCandidateSource source;
  private final TrendRuleV1 rule;

  public TrendInputProjection(TrendCandidateSource source) {
    this(source, TrendRuleV1.standard());
  }

  public TrendInputProjection(TrendCandidateSource source, TrendRuleV1 rule) {
    this.source = Objects.requireNonNull(source, "source");
    this.rule = Objects.requireNonNull(rule, "rule");
  }

  /** Evaluates the v1 trend rule over the stored results of {@code userId}. */
  public TrendEvaluation project(UUID userId) {
    Objects.requireNonNull(userId, "userId");
    List<TrendCandidate> candidates = Objects.requireNonNull(source.candidatesOf(userId), "candidates");
    return rule.evaluate(candidates);
  }

  /** Evaluates the v1 trend rule for every user in {@code userIds}, preserving iteration order. */
  public Map<UUID, TrendEvaluation> projectAll(Collection<UUID> userIds) {
    Objects.requireNonNull(userIds, "userIds");
    Map<UUID, TrendEvaluation> out = new LinkedHashMap<>();
    for (UUID userId : userIds) {
      out.put(Objects.requireNonNull(userId, "userId"), project(userId));
    }
    return out;
  }
}
