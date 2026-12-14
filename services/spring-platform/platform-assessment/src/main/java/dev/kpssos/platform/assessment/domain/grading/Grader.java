package dev.kpssos.platform.assessment.domain.grading;

import dev.kpssos.platform.assessment.domain.scoring.ScoringRule;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;

/**
 * Deterministic server-side MCQ grading (Wave 9 W9-D; WAVE9_EXECUTION_BRIEF T6, §AI17: no LLM).
 *
 * <ul>
 *   <li>per question: {@code CORRECT} iff the selected option id equals the pinned key, {@code BLANK} iff nothing was
 *       selected, else {@code WRONG}. Grading compares option IDS only, so the position of the key in the option list
 *       never changes a tally;
 *   <li>per section (the QB subject wire value): counts, then the {@link ScoringRule} net (exact, scale 2).
 * </ul>
 *
 * Pure: no I/O, no clock.
 */
public final class Grader {

  private Grader() {}

  /** The outcome of one question. */
  public static Outcome outcomeOf(UUID selectedOptionId, UUID correctOptionId) {
    Objects.requireNonNull(correctOptionId, "correctOptionId");
    if (selectedOptionId == null) {
      return Outcome.BLANK;
    }
    return selectedOptionId.equals(correctOptionId) ? Outcome.CORRECT : Outcome.WRONG;
  }

  /**
   * Grades {@code answers} (attempt position order, one entry per question, unanswered questions with a {@code null}
   * selection) under {@code rule}.
   *
   * @throws IllegalArgumentException on an empty attempt or a repeated question version
   */
  public static GradingResult grade(List<GradableAnswer> answers, ScoringRule rule) {
    Objects.requireNonNull(answers, "answers");
    Objects.requireNonNull(rule, "rule");
    if (answers.isEmpty()) {
      throw new IllegalArgumentException("an attempt holds at least one question");
    }
    Set<UUID> seen = new HashSet<>();
    List<QuestionOutcome> outcomes = new ArrayList<>(answers.size());
    Map<String, int[]> counts = new TreeMap<>(); // String natural order = ordinal UTF-16 code-unit order
    for (GradableAnswer answer : answers) {
      Objects.requireNonNull(answer, "answer");
      if (!seen.add(answer.questionVersionId())) {
        throw new IllegalArgumentException("a question version appears twice in one attempt");
      }
      Outcome outcome = outcomeOf(answer.selectedOptionId(), answer.correctOptionId());
      outcomes.add(new QuestionOutcome(answer.questionVersionId(), outcome));
      int[] c = counts.computeIfAbsent(answer.section(), k -> new int[3]);
      c[outcome.ordinal()]++;
    }
    List<SectionTally> sections = new ArrayList<>(counts.size());
    for (Map.Entry<String, int[]> e : counts.entrySet()) {
      int correct = e.getValue()[Outcome.CORRECT.ordinal()];
      int wrong = e.getValue()[Outcome.WRONG.ordinal()];
      int blank = e.getValue()[Outcome.BLANK.ordinal()];
      sections.add(new SectionTally(e.getKey(), correct, wrong, blank, rule.net(correct, wrong, blank)));
    }
    return new GradingResult(outcomes, sections);
  }
}
