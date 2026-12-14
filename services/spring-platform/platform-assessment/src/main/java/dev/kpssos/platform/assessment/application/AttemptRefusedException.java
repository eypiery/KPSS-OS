package dev.kpssos.platform.assessment.application;

import java.util.Objects;

/** A typed attempt-engine refusal ({@link AttemptRefusal}). The message is the stable code only: no id, content or key. */
public final class AttemptRefusedException extends RuntimeException {

  private final AttemptRefusal refusal;

  public AttemptRefusedException(AttemptRefusal refusal) {
    super(Objects.requireNonNull(refusal, "refusal").name());
    this.refusal = refusal;
  }

  public AttemptRefusal refusal() {
    return refusal;
  }
}
