package dev.kpssos.platform.learning.shadow;

import java.util.Objects;

/**
 * An envelope that is not a valid {@code learning_fact_stream} fact (WAVE7_EXECUTION_BRIEF §4 W7-F "INVALID_ENVELOPE").
 * The message is a FIXED category plus a field path — never a value from the envelope (V019 incidents carry keys, codes
 * and digests only).
 */
public final class InvalidLearningEnvelopeException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  private final String reason;

  public InvalidLearningEnvelopeException(String reason) {
    super("INVALID_ENVELOPE: " + Objects.requireNonNull(reason, "reason"));
    this.reason = reason;
  }

  /** The fixed category and field path (no envelope value). */
  public String reason() {
    return reason;
  }
}
