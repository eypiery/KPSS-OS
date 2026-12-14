package dev.kpssos.platform.assessment.parity;

import dev.kpssos.platform.assessment.backfill.HistoricalBaselinePage;
import dev.kpssos.platform.assessment.backfill.HistoricalExamRecord;
import dev.kpssos.platform.assessment.domain.trend.SubjectTrend;
import dev.kpssos.platform.assessment.domain.trend.TrendCandidate;
import dev.kpssos.platform.assessment.domain.trend.TrendEvaluation;
import dev.kpssos.platform.assessment.domain.trend.TrendRuleV1;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Legacy trend-inputs port for W9-R parity (optional live/golden {@code /v1/internal/exams/trend-inputs} source), plus
 * derivation of the expected {@link TrendEvaluation} directly from a baseline user's exams using W9-D's {@link
 * TrendRuleV1}.
 */
public interface LegacyTrendSource {

  /** The legacy {@code getCronTrendInputs} subjects for {@code userId}, in ordinal {@code subjectId} order. */
  List<SubjectTrend> fetchTrendInputs(UUID userId);

  /** Evaluates {@link TrendRuleV1} over a {@link HistoricalBaselinePage.User}'s exams. */
  static TrendEvaluation evaluateBaselineUser(HistoricalBaselinePage.User user, TrendRuleV1 rule) {
    Objects.requireNonNull(user, "user");
    Objects.requireNonNull(rule, "rule");
    List<TrendCandidate> candidates = new ArrayList<>();
    for (HistoricalExamRecord exam : user.exams()) {
      for (HistoricalExamRecord.SubjectResult subject : exam.subjects()) {
        candidates.add(
            new TrendCandidate(
                exam.id(),
                exam.type(),
                exam.date(),
                exam.createdAt(),
                subject.subjectId(),
                subject.net()));
      }
    }
    return rule.evaluate(candidates);
  }
}
