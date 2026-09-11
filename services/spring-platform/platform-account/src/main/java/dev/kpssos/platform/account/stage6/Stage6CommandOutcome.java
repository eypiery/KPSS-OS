package dev.kpssos.platform.account.stage6;

/** A bounded, low-cardinality outcome for {@link Stage6CanaryTelemetry#commandOutcome}. */
public enum Stage6CommandOutcome {
  SUCCESS("success"),
  REJECTED("rejected"),
  FAILURE("failure");

  private final String wire;

  Stage6CommandOutcome(String wire) {
    this.wire = wire;
  }

  public String wire() {
    return wire;
  }
}
