package dev.kpssos.platform.assessment.domain.attempt;

import java.util.Objects;

/** A refused {@link Attempt} transition (W9-D). The message is the stable failure code only. */
public final class AttemptException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  private final AttemptFailure failure;

  public AttemptException(AttemptFailure failure) {
    super(Objects.requireNonNull(failure, "failure").name());
    this.failure = failure;
  }

  public AttemptFailure failure() {
    return failure;
  }
}
