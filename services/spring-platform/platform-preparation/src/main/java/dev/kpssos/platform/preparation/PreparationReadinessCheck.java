package dev.kpssos.platform.preparation;

import dev.kpssos.platform.foundation.health.ReadinessCheck;

/**
 * Readiness fails when the Preparation context is active but its datastore is not reachable
 * (§DP27). Liveness is unaffected. The result detail is a safe token; it never carries a URL,
 * credential or schema-owner hint.
 */
public class PreparationReadinessCheck implements ReadinessCheck {

  private final PreparationPersistenceProbe probe;

  public PreparationReadinessCheck(PreparationPersistenceProbe probe) {
    this.probe = probe;
  }

  @Override
  public String name() {
    return "preparation";
  }

  @Override
  public Result check() {
    return probe.probe() ? Result.up() : Result.down("unreachable");
  }
}
