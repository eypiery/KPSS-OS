package dev.kpssos.platform.app.bootstrap;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * {@code kpss.platform.bootstrap.local.*} — the LOCAL bootstrap command (Wave 3 gap S1). Disabled by default; even when
 * enabled it is wired only in a strict non-production environment ({@link LocalBootstrapEnabledCondition}).
 *
 * @param enabled run the bootstrap once at startup
 * @param batchSize learners per baseline-migration transaction
 * @param correlationId the root lineage id stamped on the publication events
 * @param curriculumSnapshotPath when set, the CurriculumVersion is published from this LOCAL Core snapshot (legacy ids
 *     filled, {@code SnapshotLegacyCurriculumSource}) instead of the bundled canonical JSON
 * @param learnerSource the legacy learner-state owners (Wave 3 gap S2)
 */
@ConfigurationProperties(prefix = "kpss.platform.bootstrap.local")
public record LocalBootstrapProperties(
    @DefaultValue("false") boolean enabled,
    @DefaultValue("100") int batchSize,
    @DefaultValue("local-bootstrap") String correlationId,
    String curriculumSnapshotPath,
    @DefaultValue LearnerSource learnerSource) {

  /**
   * @param callerId the Stage-1 caller id of this workload at the owners (the allowlisted {@code platform-preparation})
   * @param credential the pair credential — supplied only via the environment, never committed, never logged
   */
  public record LearnerSource(
      String progressBaseUrl,
      String plannerBaseUrl,
      String examsBaseUrl,
      @DefaultValue("platform-preparation") String callerId,
      String credential,
      @DefaultValue("5s") Duration connectTimeout,
      @DefaultValue("15s") Duration requestTimeout) {

    @Override
    public String toString() {
      return "LearnerSource[callerId=" + callerId + ", credential=<redacted>]";
    }
  }
}
