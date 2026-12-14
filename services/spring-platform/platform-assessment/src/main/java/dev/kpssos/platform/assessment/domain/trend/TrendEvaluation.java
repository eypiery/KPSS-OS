package dev.kpssos.platform.assessment.domain.trend;

import java.util.List;
import java.util.Objects;

/**
 * The trend rule's answer for one learner (W9-D).
 *
 * <ul>
 *   <li>{@code subjects}: the determined trend inputs, sorted by {@code subjectId} (ordinal UTF-16);
 *   <li>{@code ambiguousSubjectIds}: subjects whose selection depends on the undefined legacy tie order (two candidate
 *       rows with equal {@code (date, createdAt)} inside or at the edge of the newest three), sorted the same way. They
 *       are never reported as determined (C9: a tie is AMBIGUOUS, never CLEAN).
 * </ul>
 *
 * A subject with fewer than three {@code genel_deneme} results appears in neither list (the legacy rule emits nothing).
 */
public record TrendEvaluation(List<SubjectTrend> subjects, List<String> ambiguousSubjectIds) {

  public TrendEvaluation {
    subjects = List.copyOf(Objects.requireNonNull(subjects, "subjects"));
    ambiguousSubjectIds = List.copyOf(Objects.requireNonNull(ambiguousSubjectIds, "ambiguousSubjectIds"));
  }

  /** {@code true} iff at least one subject is AMBIGUOUS. */
  public boolean ambiguous() {
    return !ambiguousSubjectIds.isEmpty();
  }
}
