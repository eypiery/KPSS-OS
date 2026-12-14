package dev.kpssos.platform.assessment.domain.grading;

import java.util.List;
import java.util.Objects;

/**
 * The deterministic grade of one attempt (W9-D; T6): the per-question outcomes in attempt position order and one
 * {@link SectionTally} per section present, sorted by section in ordinal (UTF-16 code-unit) order.
 */
public record GradingResult(List<QuestionOutcome> questions, List<SectionTally> sections) {

  public GradingResult {
    questions = List.copyOf(Objects.requireNonNull(questions, "questions"));
    sections = List.copyOf(Objects.requireNonNull(sections, "sections"));
  }
}
