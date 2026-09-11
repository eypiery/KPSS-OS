package dev.kpssos.platform.account.stage6;

/**
 * The outcome of a {@link CanaryRoutingPolicy} decision — a bounded, low-cardinality value
 * safe to use as a telemetry attribute (§O11 / §M38 "no business IDs as metric labels").
 */
public enum RoutingDecision {
  /** Eligible for the LOCAL Stage-6 target command path (test-only; never production traffic). */
  TARGET_TEST("target_test"),
  /** Not eligible for the target path — the request belongs on the legacy path. */
  LEGACY("legacy"),
  /** The decision could not be made safely (ambiguous input, unknown mode) — denied, fail closed. */
  DENY("deny");

  private final String wire;

  RoutingDecision(String wire) {
    this.wire = wire;
  }

  public String wire() {
    return wire;
  }
}
