package dev.kpssos.platform.assessment.domain.grading;

import java.util.Objects;
import java.util.UUID;

/**
 * One question of a submitted attempt, ready to grade (W9-D; T6): the pinned question version, its section (the QB
 * subject wire value), the learner's selected option ({@code null} = blank) and the pinned key.
 *
 * <p>A missing key is a defect, never a default: {@code correctOptionId} is required.
 */
public record GradableAnswer(UUID questionVersionId, String section, UUID selectedOptionId, UUID correctOptionId) {

  public GradableAnswer {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    Objects.requireNonNull(section, "section");
    if (section.isEmpty()) {
      throw new IllegalArgumentException("section must not be empty");
    }
    Objects.requireNonNull(correctOptionId, "correctOptionId");
  }
}
