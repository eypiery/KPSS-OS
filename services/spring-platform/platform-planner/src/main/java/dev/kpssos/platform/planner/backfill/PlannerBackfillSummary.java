package dev.kpssos.platform.planner.backfill;

import dev.kpssos.platform.planner.store.PlannerBackfillStore.RejectionReason;
import java.util.Collections;
import java.util.EnumMap;
import java.util.Map;
import java.util.Objects;

/**
 * W8-E — the outcome of one {@link PlannerBackfill#run} invocation (counts only; never row values).
 *
 * @param runKey the run key
 * @param alreadyCompleted the run key had already completed before this invocation: nothing was read or written
 * @param imported learners imported in this invocation (checkpoint {@code completed})
 * @param rejected learners not imported in this invocation, per reason (checkpoint {@code rejected}); every reason present
 * @param skipped learners already finished (completed or rejected) under this run key
 * @param mirrorRowsWritten {@code planner_program_day} + {@code planner_task} rows inserted or changed (an identical row
 *     writes nothing, so a re-run over the same legacy state reports 0)
 * @param sealedRecordsWritten {@code planner_sealed_day} records written (a day already recorded is never touched)
 * @param unmapped {@code planner_unmapped} rows written (task topic keys that did not resolve, T9)
 */
public record PlannerBackfillSummary(
    String runKey,
    boolean alreadyCompleted,
    int imported,
    Map<RejectionReason, Integer> rejected,
    int skipped,
    int mirrorRowsWritten,
    int sealedRecordsWritten,
    int unmapped) {

  public PlannerBackfillSummary {
    Objects.requireNonNull(runKey, "runKey");
    EnumMap<RejectionReason, Integer> copy = new EnumMap<>(RejectionReason.class);
    for (RejectionReason r : RejectionReason.values()) {
      copy.put(r, 0);
    }
    copy.putAll(Objects.requireNonNull(rejected, "rejected"));
    rejected = Collections.unmodifiableMap(copy);
    if (imported < 0 || skipped < 0 || mirrorRowsWritten < 0 || sealedRecordsWritten < 0 || unmapped < 0) {
      throw new IllegalArgumentException("counts are never negative");
    }
  }

  /** Learners rejected in this invocation, over every reason. */
  public int rejectedTotal() {
    return rejected.values().stream().mapToInt(Integer::intValue).sum();
  }

  public int rejected(RejectionReason reason) {
    return rejected.get(reason);
  }
}
