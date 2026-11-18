package dev.kpssos.platform.learning;

import dev.kpssos.platform.foundation.health.ReadinessCheck;

/**
 * Readiness fails when the Learning context is active but its runtime datastore is not reachable (§DP27). Liveness is
 * unaffected. The readiness key is {@value #NAME}; the result detail is a safe token and never carries a URL,
 * credential or schema-owner hint. Mapping readiness (T9) is a separate, Learning-internal concept and is NOT part of
 * this check.
 */
public class LearningReadinessCheck implements ReadinessCheck {

  /** The readiness key under {@code /health/ready}. */
  public static final String NAME = "learning";

  private final LearningPersistenceProbe probe;

  public LearningReadinessCheck(LearningPersistenceProbe probe) {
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
