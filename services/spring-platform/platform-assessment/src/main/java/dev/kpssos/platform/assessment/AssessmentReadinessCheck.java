package dev.kpssos.platform.assessment;

import dev.kpssos.platform.foundation.health.ReadinessCheck;

/**
 * Readiness fails when the Assessment context is active but its runtime datastore is not reachable (§DP27). Liveness is
 * unaffected. The readiness key is {@value #NAME}; the result detail is a safe token and never carries a URL,
 * credential or role name.
 */
public class AssessmentReadinessCheck implements ReadinessCheck {

  /** The readiness key under {@code /health/ready}. */
  public static final String NAME = "assessment";

  private final AssessmentPersistenceProbe probe;

  public AssessmentReadinessCheck(AssessmentPersistenceProbe probe) {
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
