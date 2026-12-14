package dev.kpssos.platform.app.assessment.backfill;

import dev.kpssos.platform.assessment.backfill.BackfillSummary;
import dev.kpssos.platform.assessment.backfill.HistoricalBackfillService;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;

/**
 * The OPERATOR entry point of the historical backfill (WAVE9_EXECUTION_BRIEF §2 T8, §4 W9-H; the W7-H {@code
 * LearningBackfillRunner} form): runs {@link HistoricalBackfillService#run} ONCE at startup for the configured run key,
 * after the migration gate and every context privilege guard. Exists only behind {@link
 * AssessmentBackfillEnabledCondition} — never on a normal or production boot.
 *
 * <p>Fail closed: any source, contract, eligibility or store failure propagates and aborts startup; every committed user
 * keeps its checkpoint, so a corrected re-run under the same key resumes. The log line carries bounded counters only —
 * never a row, an id or a credential.
 */
public final class AssessmentBackfillRunner implements ApplicationRunner, Ordered {

  private final HistoricalBackfillService service;
  private final String runKey;
  private final StructuredLogger log;
  private final AtomicReference<BackfillSummary> lastSummary = new AtomicReference<>();

  public AssessmentBackfillRunner(HistoricalBackfillService service, String runKey, StructuredLogger log) {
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
    BackfillSummary summary = service.run(runKey);
    lastSummary.set(summary);
    Map<String, Object> fields = new LinkedHashMap<>();
    fields.put("pages", summary.pages());
    fields.put("users_seen", summary.usersSeen());
    fields.put("imported", summary.imported());
    fields.put("unchanged", summary.unchanged());
    fields.put("skipped_ineligible", summary.skippedIneligible());
    fields.put("skipped_not_established", summary.skippedNotEstablished());
    fields.put("results_written", summary.resultsWritten());
    fields.put("results_deleted", summary.resultsDeleted());
    log.info("assessment.backfill.completed", "Assessment historical backfill finished", fields);
  }

  /** The summary of the startup run ({@code null} before it ran). */
  public BackfillSummary lastSummary() {
    return lastSummary.get();
  }
}
