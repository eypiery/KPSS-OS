package dev.kpssos.platform.planner;

import dev.kpssos.platform.foundation.health.ReadinessCheck;

/**
 * Readiness fails when the Planner context is active but its runtime datastore is not reachable (§DP27). Liveness is
 * unaffected. The readiness key is {@value #NAME}; the result detail is a safe token and never carries a URL, credential
 * or schema-owner hint.
 */
public class PlannerReadinessCheck implements ReadinessCheck {

  /** The readiness key under {@code /health/ready}. */
  public static final String NAME = "planner";

  private final PlannerPersistenceProbe probe;

  public PlannerReadinessCheck(PlannerPersistenceProbe probe) {
    this.probe = probe;
  }

  @Override
  public String name() {
    return NAME;
  }

  @Override
  public Result check() {
    return probe.probe() ? Result.up() : Result.down("unreachable");
  }
}
