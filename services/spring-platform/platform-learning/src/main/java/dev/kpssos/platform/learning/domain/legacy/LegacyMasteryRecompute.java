package dev.kpssos.platform.learning.domain.legacy;

import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryModel.MasteryComponents;
import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryModel.MasteryResult;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * W7-D1 — the legacy nightly mastery recompute of one topic over mirror rows, exactly as progress-api {@code
 * runCronMastery} computes it ({@code postgres-progress-repository.ts}; WAVE7_EXECUTION_BRIEF §1 C7, §2 T10, T20):
 *
 * <pre>
 * sessions  = SELECT correct, question_count FROM study_sessions WHERE topic_id = :topic ORDER BY date DESC, created_at DESC LIMIT 50
 * accuracy  = totalQuestions &gt; 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0
 * item      = SELECT current_step, status FROM sr_items WHERE ref_type = 'konu' AND topic_id = :topic ORDER BY updated_at DESC LIMIT 1
 * srLevel   = item ? srStepToLevelScore(current_step, status) : 0
 * mastery   = calculateMasteryScore({ accuracy, srLevel, examNormPerf: null })
 * </pre>
 *
 * The mirror holds {@code date} as a T22 {@code LegacyDate} and {@code created_at} / {@code updated_at} as T22
 * microsecond {@code LegacyTimestamp} text, whose fixed-width ISO form orders exactly as PostgreSQL orders the values
 * (years 0001–9999). Where PostgreSQL's choice is not reproducible, the result is {@link Indeterminate}, never a guess:
 *
 * <ul>
 *   <li>more than 50 sessions and an order key that is not ISO text (the {@code UNREPRESENTABLE} token: BC / five-digit /
 *       {@code infinity} values whose order the token erases) → {@link Reason#UNORDERABLE_SESSION_KEY};
 *   <li>more than 50 sessions and a tie of {@code (date, created_at)} across the LIMIT boundary whose rows differ in
 *       {@code (question_count, correct)} (PostgreSQL may return any of them) → {@link Reason#TIE_AT_SESSION_WINDOW_BOUNDARY};
 *   <li>several konu items that could be "newest" (a tie on {@code updated_at}, or a non-ISO key among several items)
 *       with different level scores → {@link Reason#AMBIGUOUS_NEWEST_SR_ITEM}.
 * </ul>
 *
 * W7-K counts an indeterminate topic as not formula-checkable; it never reports it as a mismatch.
 */
public final class LegacyMasteryRecompute {

  /** The session window ({@code LIMIT 50}). */
  public static final int SESSION_WINDOW = 50;

  private static final Pattern ISO_DATE = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");
  private static final Pattern ISO_TIMESTAMP = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{6}Z$");

  private LegacyMasteryRecompute() {}

  /** One mirrored {@code study_sessions} row (only the columns the recompute reads). */
  public record RecomputeSession(String topicId, String date, String createdAt, int questionCount, int correct) {
    public RecomputeSession {
      Objects.requireNonNull(topicId, "topicId");
      Objects.requireNonNull(date, "date");
      Objects.requireNonNull(createdAt, "createdAt");
    }

    boolean orderable() {
      return ISO_DATE.matcher(date).matches() && ISO_TIMESTAMP.matcher(createdAt).matches();
    }

    String orderKey() {
      return date + "|" + createdAt;
    }
  }

  /** One mirrored {@code sr_items} row (only the columns the recompute reads); {@code topicId} may be null. */
  public record RecomputeSrItem(String refType, String topicId, String updatedAt, int currentStep, String status) {
    public RecomputeSrItem {
      Objects.requireNonNull(refType, "refType");
      Objects.requireNonNull(updatedAt, "updatedAt");
      Objects.requireNonNull(status, "status");
    }

    boolean orderable() {
      return ISO_TIMESTAMP.matcher(updatedAt).matches();
    }
  }

  /** Why the recompute cannot reproduce PostgreSQL's choice. */
  public enum Reason {
    UNORDERABLE_SESSION_KEY,
    TIE_AT_SESSION_WINDOW_BOUNDARY,
    AMBIGUOUS_NEWEST_SR_ITEM
  }

  /** The recompute's answer. */
  public sealed interface RecomputeResult permits Recomputed, Indeterminate {}

  /** The value {@code runCronMastery} writes (score, components) and reports (accuracy, accumulated questions). */
  public record Recomputed(
      long masteryScore, MasteryComponents components, long last50AccuracyPct, int srLevelScore, long accumulatedQuestions)
      implements RecomputeResult {
    public Recomputed {
      Objects.requireNonNull(components, "components");
    }
  }

  /** PostgreSQL's choice is not reproducible from the mirror. */
  public record Indeterminate(Reason reason) implements RecomputeResult {
    public Indeterminate {
      Objects.requireNonNull(reason, "reason");
    }
  }

  /** The inline accuracy expression of {@code runCronMastery}, with the same double arithmetic. */
  public static long accuracyPct(long totalCorrect, long totalQuestions) {
    return totalQuestions > 0 ? Math.round(((double) totalCorrect / (double) totalQuestions) * 100) : 0;
  }

  /** Recomputes the mastery of {@code topicKey} over one learner's mirrored sessions and SR items. */
  public static RecomputeResult recompute(
      String topicKey, Collection<RecomputeSession> sessions, Collection<RecomputeSrItem> srItems) {
    Objects.requireNonNull(topicKey, "topicKey");
    Objects.requireNonNull(sessions, "sessions");
    Objects.requireNonNull(srItems, "srItems");

    List<RecomputeSession> topicSessions = new ArrayList<>();
    for (RecomputeSession s : sessions) {
      if (topicKey.equals(Objects.requireNonNull(s, "session").topicId())) topicSessions.add(s);
    }
    List<RecomputeSession> window;
    if (topicSessions.size() <= SESSION_WINDOW) {
      window = topicSessions;
    } else {
      for (RecomputeSession s : topicSessions) {
        if (!s.orderable()) return new Indeterminate(Reason.UNORDERABLE_SESSION_KEY);
      }
      topicSessions.sort(Comparator.comparing(RecomputeSession::orderKey).reversed());
      String boundary = topicSessions.get(SESSION_WINDOW - 1).orderKey();
      if (topicSessions.get(SESSION_WINDOW).orderKey().equals(boundary)) {
        RecomputeSession first = null;
        for (RecomputeSession s : topicSessions) {
          if (!s.orderKey().equals(boundary)) continue;
          if (first == null) {
            first = s;
          } else if (s.questionCount() != first.questionCount() || s.correct() != first.correct()) {
            return new Indeterminate(Reason.TIE_AT_SESSION_WINDOW_BOUNDARY);
          }
        }
      }
      window = topicSessions.subList(0, SESSION_WINDOW);
    }

    long totalQuestions = 0;
    long totalCorrect = 0;
    for (RecomputeSession s : window) {
      totalQuestions += s.questionCount();
      totalCorrect += s.correct();
    }
    long accuracy = accuracyPct(totalCorrect, totalQuestions);

    List<RecomputeSrItem> konu = new ArrayList<>();
    for (RecomputeSrItem item : srItems) {
      Objects.requireNonNull(item, "srItem");
      if ("konu".equals(item.refType()) && topicKey.equals(item.topicId())) konu.add(item);
    }
    int srLevel = 0;
    if (!konu.isEmpty()) {
      List<RecomputeSrItem> candidates;
      if (konu.size() == 1 || konu.stream().anyMatch(i -> !i.orderable())) {
        candidates = konu;
      } else {
        String newest = konu.stream().map(RecomputeSrItem::updatedAt).max(Comparator.naturalOrder()).orElseThrow();
        candidates = konu.stream().filter(i -> i.updatedAt().equals(newest)).toList();
      }
      srLevel = LegacySrLadder.levelScore(candidates.get(0).currentStep(), candidates.get(0).status());
      for (RecomputeSrItem candidate : candidates) {
        if (LegacySrLadder.levelScore(candidate.currentStep(), candidate.status()) != srLevel) {
          return new Indeterminate(Reason.AMBIGUOUS_NEWEST_SR_ITEM);
        }
      }
    }

    MasteryResult mastery = LegacyMasteryModel.calculate(accuracy, srLevel, null);
    return new Recomputed(mastery.score(), mastery.components(), accuracy, srLevel, totalQuestions);
  }
}
