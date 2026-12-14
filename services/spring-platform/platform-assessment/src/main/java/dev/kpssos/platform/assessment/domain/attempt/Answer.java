package dev.kpssos.platform.assessment.domain.attempt;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/** The learner's current answer to one question of an attempt (W9-D). {@code selectedOptionId == null} = blank. */
public record Answer(UUID questionVersionId, UUID selectedOptionId, Instant answeredAt) {

  public Answer {
    Objects.requireNonNull(questionVersionId, "questionVersionId");
    Objects.requireNonNull(answeredAt, "answeredAt");
  }

  public boolean blank() {
    return selectedOptionId == null;
  }
}
