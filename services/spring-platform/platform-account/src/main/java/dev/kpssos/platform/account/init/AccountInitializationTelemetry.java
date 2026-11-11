package dev.kpssos.platform.account.init;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.api.metrics.LongCounter;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Bounded W2-C observability through the EXISTING foundation OpenTelemetry SDK (§O4). Every
 * label is a small closed set (§O11); NOTHING here carries a {@code user_id}, a raw UUID, a
 * {@code batch_id}, a cursor, the source-view digest, an email, a raw error or raw SQL. The
 * structured logs carry counts and a safe {@code schema} token only (§O6 / §O12).
 */
public final class AccountInitializationTelemetry {

  private static final AttributeKey<String> DISPOSITION = AttributeKey.stringKey("disposition");
  private static final AttributeKey<String> OUTCOME = AttributeKey.stringKey("outcome");
  private static final AttributeKey<String> CLASSIFICATION = AttributeKey.stringKey("classification");
  private static final AttributeKey<String> GAP_CLASS = AttributeKey.stringKey("gap_class");

  private final StructuredLogger log;
  private final LongCounter identities;
  private final LongCounter batches;
  private final LongCounter rejections;
  private final LongCounter reconciliationGaps;
  private final LongCounter reconciliationRuns;
  private final LongCounter divergenceSignals;

  public AccountInitializationTelemetry(OpenTelemetry openTelemetry, StructuredLogger log) {
    this.log = log;
    var meter = openTelemetry.getMeter("dev.kpssos.platform.account.init");
    this.identities =
        meter
            .counterBuilder("account_lifecycle.initialization.identities")
            .setDescription("Enumerated identities processed by baseline initialization, by disposition")
            .build();
    this.batches =
        meter
            .counterBuilder("account_lifecycle.initialization.batch")
            .setDescription("Initialization batch outcomes, by bounded outcome")
            .build();
    this.rejections =
        meter
            .counterBuilder("account_lifecycle.initialization.rejected")
            .setDescription("Initialization / reconciliation fail-closed rejections, by classification")
            .build();
    this.reconciliationGaps =
        meter
            .counterBuilder("account_lifecycle.reconciliation.gap")
            .setDescription("Reconciliation gaps observed (never repaired), by gap class")
            .build();
    this.reconciliationRuns =
        meter
            .counterBuilder("account_lifecycle.reconciliation.run")
            .setDescription("Continuous reconciliation runner passes, by bounded outcome")
            .build();
    this.divergenceSignals =
        meter
            .counterBuilder("account_lifecycle.reconciliation.divergence")
            .setDescription("Reconciliation passes that found standing diverging from the identity enumeration")
            .build();
  }

  /** {@code disposition ∈ {bootstrapped, excluded_protected}}. */
  void identitiesProcessed(long bootstrapped, long excludedProtected) {
    if (bootstrapped > 0) {
      identities.add(bootstrapped, Attributes.of(DISPOSITION, "bootstrapped"));
    }
    if (excludedProtected > 0) {
      identities.add(excludedProtected, Attributes.of(DISPOSITION, "excluded_protected"));
    }
  }

  /** {@code outcome ∈ {started, resumed, completed, already_complete}}. */
  void batchOutcome(String outcome, long eligibleProcessed, long excludedProcessed) {
    batches.add(1, Attributes.of(OUTCOME, outcome));
    Map<String, Object> fields = new LinkedHashMap<>();
    fields.put("schema", "account_lifecycle");
    fields.put("outcome", outcome);
    fields.put("eligible_processed", eligibleProcessed);
    fields.put("excluded_processed", excludedProcessed);
    log.info("account.initialization.batch", "Account Lifecycle initialization batch " + outcome, fields);
  }

  /** {@code classification ∈ {malformed_enumeration, contradiction, source_drift, batch_id_reuse, stale_worker}}. */
  void rejected(String classification) {
    rejections.add(1, Attributes.of(CLASSIFICATION, classification));
    log.warn(
        "account.initialization.rejected",
        "Account Lifecycle initialization fail-closed",
        Map.of("schema", "account_lifecycle", "classification", classification));
  }

  void reconciliationGap(String gapClass, long count) {
    if (count > 0) {
      reconciliationGaps.add(count, Attributes.of(GAP_CLASS, gapClass));
    }
  }

  /**
   * One {@link AccountReconciliationRunner} pass. {@code outcome ∈ {disabled, clean, diverged,
   * failed}}; the per-class gap counts are carried by {@link #reconciliationGap} (a bounded enum
   * label). Nothing here names a subject.
   */
  void reconciliationRun(String outcome) {
    reconciliationRuns.add(1, Attributes.of(OUTCOME, outcome));
  }

  /**
   * The divergence signal: emitted once per diverged pass, with the bounded per-class counts in
   * the structured log only (class labels are a closed enum; no subject, no sample). The alert
   * THRESHOLD on this signal is an owner decision, not encoded here.
   */
  void reconciliationDivergence(long totalGaps, Map<String, Long> gapCountsByClass) {
    divergenceSignals.add(1);
    Map<String, Object> fields = new LinkedHashMap<>();
    fields.put("schema", "account_lifecycle");
    fields.put("gap_count", totalGaps);
    gapCountsByClass.forEach((gapClass, count) -> fields.put("gap_" + gapClass, count));
    log.warn(
        "account.reconciliation.divergence",
        "Account Lifecycle standing diverges from the authorized identity enumeration (nothing repaired)",
        fields);
  }

  void reconciliationSummary(long enumeratedTotal, long standingTotal, long totalGaps) {
    Map<String, Object> fields = new LinkedHashMap<>();
    fields.put("schema", "account_lifecycle");
    fields.put("enumerated_total", enumeratedTotal);
    fields.put("standing_total", standingTotal);
    fields.put("gap_count", totalGaps);
    log.info(
        "account.reconciliation.summary",
        "Account Lifecycle initialization reconciliation completed (read-only)",
        fields);
  }
}
