package dev.kpssos.platform.planner.shadow;

import java.util.Objects;

/**
 * W8-F — an envelope that is not a valid {@code learner_planner_facts} fact (WAVE8_EXECUTION_BRIEF §4 W8-F "a malformed
 * envelope → incident"). The message is a FIXED category plus a field path — never a value from the envelope (V020
 * incidents carry keys, codes and digests only).
 */
public final class InvalidPlannerEnvelopeException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  private final String reason;

  public InvalidPlannerEnvelopeException(String reason) {
    super("INVALID_ENVELOPE: " + Objects.requireNonNull(reason, "reason"));
    this.reason = reason;
  }

  /** The fixed category and field path (no envelope value). */
  public String reason() {
    return reason;
  }
}
