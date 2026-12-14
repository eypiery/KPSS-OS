package dev.kpssos.platform.app.planner;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.planner.backfill.PlannerBackfill;
import dev.kpssos.platform.planner.backfill.PlannerBackfillSummary;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;

/**
 * The OPERATOR entry point of the Planner baseline backfill (W8-E {@link PlannerBackfill}, wired by W8-H;
 * WAVE8_EXECUTION_BRIEF §2 T12, W7-H {@code LearningBackfillRunner} precedent): runs {@link PlannerBackfill#run} ONCE at
 * startup, after the migration and every runtime-privilege gate, for the configured run key. Exists only behind {@link
 * PlannerBackfillEnabledCondition} — never on a normal or production boot.
 *
 * <p>Before anything is read from planner-api or imported, the import-only pool is checked against its EXACT V020
 * boundary ({@link PlannerBackfillPrivilegeGuard}); an under- or over-privileged backfill role aborts startup. Fail
 * closed: any port, contract or store failure propagates and aborts startup; finished learners keep their checkpoints, so
 * a corrected re-run under the same key resumes. The log line carries bounded counters only — never a row, an id or a
 * credential.
 */
public final class PlannerBackfillRunner implements ApplicationRunner, Ordered {

  private final PlannerBackfillPrivilegeGuard privilegeGuard;
  private final PlannerBackfill backfill;
  private final String runKey;
  private final StructuredLogger log;
  private final AtomicReference<PlannerBackfillSummary> lastSummary = new AtomicReference<>();

  public PlannerBackfillRunner(PlannerBackfillPrivilegeGuard privilegeGuard, PlannerBackfill backfill, String runKey, StructuredLogger log) {
    this.privilegeGuard = Objects.requireNonNull(privilegeGuard, "privilegeGuard");
    this.backfill = Objects.requireNonNull(backfill, "backfill");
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
    PlannerBackfillSummary summary = backfill.run(runKey);
    lastSummary.set(summary);
    Map<String, Integer> rejected = new TreeMap<>();
    summary.rejected().forEach((reason, n) -> rejected.put(reason.name(), n));
    Map<String, Object> fields = new LinkedHashMap<>();
    fields.put("already_completed", summary.alreadyCompleted());
    fields.put("imported", summary.imported());
    fields.put("rejected", rejected);
    fields.put("skipped", summary.skipped());
    fields.put("mirror_rows_written", summary.mirrorRowsWritten());
    fields.put("sealed_records_written", summary.sealedRecordsWritten());
    fields.put("unmapped", summary.unmapped());
    log.info("planner.backfill.completed", "Planner baseline backfill finished", fields);
  }

  /** The summary of the startup run ({@code null} before it ran). */
  public PlannerBackfillSummary lastSummary() {
    return lastSummary.get();
  }
}
