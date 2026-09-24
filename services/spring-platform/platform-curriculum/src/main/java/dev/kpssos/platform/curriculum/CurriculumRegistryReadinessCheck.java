package dev.kpssos.platform.curriculum;

import dev.kpssos.platform.foundation.health.ReadinessCheck;

/**
 * Readiness fails when the Curriculum Registry context is active but its datastore is not
 * reachable (§DP27). Liveness is unaffected. The result detail is a safe token; it never
 * carries a URL, credential or schema-owner hint.
 */
public class CurriculumRegistryReadinessCheck implements ReadinessCheck {

  private final CurriculumRegistryPersistenceProbe probe;

  public CurriculumRegistryReadinessCheck(CurriculumRegistryPersistenceProbe probe) {
    this.probe = probe;
  }

  @Override
  public String name() {
    return "curriculum_registry";
  }

  @Override
  public Result check() {
    return probe.probe() ? Result.up() : Result.down("unreachable");
  }
}
