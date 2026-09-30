package dev.kpssos.platform.curriculum;

/**
 * A recorded human review decision. {@link #APPROVED} / {@link #REJECTED} are ARTIFACT-level;
 * {@link #RESOLVED} is TOPIC-level (a human settled an ambiguous topic). Vocabulary of this slice,
 * not an architecture-level canonical enum.
 *
 * <p>NOTE: there is no "producer != reviewer" rule. MIGRATION_ROADMAP §M13.3 asks for governed,
 * reviewed mapping and human review of ambiguity; it does not lock four-eyes separation, so none is
 * invented. The review actor is recorded for audit, nothing more.
 */
public enum ReviewDecision {
  APPROVED("approved"),
  REJECTED("rejected"),
  RESOLVED("resolved");

  private final String wire;

  ReviewDecision(String wire) {
    this.wire = wire;
  }

  public String wire() {
    return wire;
  }

  public static ReviewDecision fromWire(String value) {
    for (ReviewDecision d : values()) {
      if (d.wire.equals(value)) return d;
    }
    throw new IllegalArgumentException("unknown review decision: " + value);
  }
}
