package dev.kpssos.platform.app.learning;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.learning.backfill.BackfillSummary;
import dev.kpssos.platform.learning.backfill.LearningBackfillService;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;

/**
 * The OPERATOR entry point of the Learning baseline backfill (W7-E service, wired by W7-H; WAVE7_EXECUTION_BRIEF §2 T12,
 * KE {@code KnowledgeEngineBackfillRunner} precedent): runs {@link LearningBackfillService#run} ONCE at startup, after the
 * migration and every runtime-privilege gate, for the configured run key. Exists only behind {@link
 * LearningBackfillEnabledCondition} — never on a normal or production boot.
 *
 * <p>Before anything is read from progress-api or imported, the import-only pool is checked against its EXACT V019
 * boundary ({@link LearningBackfillPrivilegeGuard}); an under- or over-privileged backfill role aborts startup. Fail
 * closed: any port, contract or store failure propagates and aborts startup; finished learners keep their checkpoints, so
 * a corrected re-run under the same key resumes. The log line carries bounded counters only — never a row, an id or a
 * credential.
 */
public final class LearningBackfillRunner implements ApplicationRunner, Ordered {

  private final LearningBackfillPrivilegeGuard privilegeGuard;
  private final LearningBackfillService service;
  private final String runKey;
  private final StructuredLogger log;
  private final AtomicReference<BackfillSummary> lastSummary = new AtomicReference<>();

  public LearningBackfillRunner(LearningBackfillPrivilegeGuard privilegeGuard, LearningBackfillService service, String runKey, StructuredLogger log) {
    this.privilegeGuard = Objects.requireNonNull(privilegeGuard, "privilegeGuard");
    this.service = Objects.requireNonNull(service, "service");
    this.runKey = Objects.requireNonNull(runKey, "runKey");
    this.log = Objects.requireNonNull(log, "log");
  }

  @Override
  public int getOrder() {
    return Ordered.LOWEST_PRECEDENCE - 100; // after the migration gate and every context privilege guard
  }

  @Override
  public void run(ApplicationArguments args) {
    privilegeGuard.enforce(); // exact import-only boundary first: nothing is read or imported on a mismatch
    BackfillSummary summary = service.run(runKey);
    lastSummary.set(summary);
    Map<String, Integer> rejected = new TreeMap<>();
    summary.rejected().forEach((reason, n) -> rejected.put(reason.name(), n));
    Map<String, Object> fields = new LinkedHashMap<>();
    fields.put("imported", summary.imported());
    fields.put("rejected", rejected);
    fields.put("skipped", summary.skipped());
    fields.put("mapping_not_sealed", summary.mappingNotSealed());
    fields.put("concept_stage_rejected", summary.conceptStageRejected());
    fields.put("quarantined", summary.quarantined());
    log.info("learning.backfill.completed", "Learning baseline backfill finished", fields);
  }

  /** The summary of the startup run ({@code null} before it ran). */
  public BackfillSummary lastSummary() {
    return lastSummary.get();
  }
}
