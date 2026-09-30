package dev.kpssos.platform.examcatalog;

import dev.kpssos.platform.foundation.health.ReadinessCheck;

/**
 * Readiness fails when the Exam Catalog context is active but its datastore is not reachable
 * (§DP27). Liveness is unaffected. The result detail is a safe token; it never carries a URL,
 * credential or schema-owner hint.
 */
public class ExamCatalogReadinessCheck implements ReadinessCheck {

  private final ExamCatalogPersistenceProbe probe;

  public ExamCatalogReadinessCheck(ExamCatalogPersistenceProbe probe) {
    this.probe = probe;
  }

  @Override
  public String name() {
    return "exam_catalog";
  }

  @Override
  public Result check() {
    return probe.probe() ? Result.up() : Result.down("unreachable");
  }
}
