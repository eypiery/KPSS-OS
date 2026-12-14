package dev.kpssos.platform.assessment.domain.trend;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;

/** The pure v1 implementation of {@link TrendRuleV1} (W9-D). Stateless. */
final class LegacyLastThreeTrendRule implements TrendRuleV1 {

  static final LegacyLastThreeTrendRule INSTANCE = new LegacyLastThreeTrendRule();

  private static final int WINDOW = 3;

  /** {@code date DESC, createdAt DESC}; equal keys stay equal (the tie is detected, never broken). */
  private static final Comparator<TrendCandidate> NEWEST_FIRST =
      Comparator.comparing(TrendCandidate::date).thenComparing(TrendCandidate::createdAt).reversed();

  private LegacyLastThreeTrendRule() {}

  @Override
  public TrendEvaluation evaluate(Collection<TrendCandidate> candidates) {
    Objects.requireNonNull(candidates, "candidates");
    Map<String, List<TrendCandidate>> bySubject = new TreeMap<>(); // ordinal UTF-16 order
    Set<String> pairs = new HashSet<>();
    for (TrendCandidate c : candidates) {
      Objects.requireNonNull(c, "candidate");
      if (!pairs.add(c.examId() + "/" + c.subjectId())) {
        throw new IllegalArgumentException("an (exam, subject) pair appears twice");
      }
      if (GENEL_DENEME.equals(c.type())) {
        bySubject.computeIfAbsent(c.subjectId(), k -> new ArrayList<>()).add(c);
      }
    }

    List<SubjectTrend> subjects = new ArrayList<>();
    List<String> ambiguous = new ArrayList<>();
    for (Map.Entry<String, List<TrendCandidate>> e : bySubject.entrySet()) {
      List<TrendCandidate> rows = e.getValue();
      if (rows.size() < WINDOW) {
        continue; // the legacy rule emits nothing below three rows, whatever the order
      }
      rows.sort(NEWEST_FIRST);
      if (tieDecidesTheWindow(rows)) {
        ambiguous.add(e.getKey());
        continue;
      }
      List<BigDecimal> chronological = List.of(rows.get(2).net(), rows.get(1).net(), rows.get(0).net());
      subjects.add(new SubjectTrend(e.getKey(), chronological, rows.get(0).examId()));
    }
    return new TrendEvaluation(subjects, ambiguous);
  }

  /** True iff two adjacent rows with equal (date, createdAt) touch ranks 1..3 (pairs (1,2), (2,3), (3,4)). */
  private static boolean tieDecidesTheWindow(List<TrendCandidate> newestFirst) {
    int lastPair = Math.min(WINDOW, newestFirst.size() - 1);
    for (int i = 0; i < lastPair; i++) {
      TrendCandidate a = newestFirst.get(i);
      TrendCandidate b = newestFirst.get(i + 1);
      if (a.date().equals(b.date()) && a.createdAt().equals(b.createdAt())) {
        return true;
      }
    }
    return false;
  }
}
