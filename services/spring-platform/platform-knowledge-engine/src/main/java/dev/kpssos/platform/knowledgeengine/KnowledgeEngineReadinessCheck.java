package dev.kpssos.platform.knowledgeengine;

import dev.kpssos.platform.foundation.health.ReadinessCheck;

/**
 * Readiness fails when the Knowledge Engine context is active but its datastore is not reachable
 * (§DP27). Liveness is unaffected. The result detail is a safe token; it never carries a URL,
 * credential or schema-owner hint.
 */
public class KnowledgeEngineReadinessCheck implements ReadinessCheck {

  private final KnowledgeEnginePersistenceProbe probe;

  public KnowledgeEngineReadinessCheck(KnowledgeEnginePersistenceProbe probe) {
    this.probe = probe;
  }

  @Override
  public String name() {
    return "knowledge_engine";
  }

  @Override
  public Result check() {
    return probe.probe() ? Result.up() : Result.down("unreachable");
  }
}
