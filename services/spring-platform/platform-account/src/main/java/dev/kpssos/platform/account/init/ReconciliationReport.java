package dev.kpssos.platform.account.init;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The read-only result of {@link AccountInitializationReconciler#reconcile}. A {@link #clean()}
 * report has zero gaps of every class. {@code gapSubjects} carries a bounded sample of the
 * offending subjects per class for local investigation — it is never emitted to telemetry and
 * never drives an automatic repair.
 */
public record ReconciliationReport(
    long enumeratedIdentities,
    long standingRows,
    Map<ReconciliationGapClass, Long> gapCounts,
    Map<ReconciliationGapClass, List<UUID>> gapSubjects) {

  public ReconciliationReport {
    gapCounts = Map.copyOf(gapCounts);
    gapSubjects = Map.copyOf(gapSubjects);
  }

  public long gapCount(ReconciliationGapClass gapClass) {
    return gapCounts.getOrDefault(gapClass, 0L);
  }

  public long totalGaps() {
    return gapCounts.values().stream().mapToLong(Long::longValue).sum();
  }

  public boolean clean() {
    return totalGaps() == 0;
  }
}
