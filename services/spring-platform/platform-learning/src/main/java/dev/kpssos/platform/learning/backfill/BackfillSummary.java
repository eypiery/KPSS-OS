package dev.kpssos.platform.learning.backfill;

import dev.kpssos.platform.learning.store.BackfillCheckpointStore.RejectionReason;
import java.util.Collections;
import java.util.EnumMap;
import java.util.Map;
import java.util.Objects;

/**
 * W7-E — the outcome of one backfill run or re-baseline (counts only; never row values).
 *
 * @param imported learners imported in this invocation (checkpoint {@code completed})
 * @param rejected learners not imported, per reason (checkpoint {@code rejected}); every reason counted, none dropped
 * @param skipped learners already finished in this run key (a resumed run)
 * @param mappingNotSealed imported learners whose concept stage refused with zero concept rows ({@code MAPPING_NOT_SEALED}:
 *     a reference answered NO_EFFECTIVE_MAPPING / NOT_READY, or the fan-in was Unavailable, T9)
 * @param noMappedTopic imported learners with nothing derivable: no topic reference resolved MAPPED and none was refused
 *     (zero concept rows; any stored ones deleted)
 * @param conceptStageRejected imported learners whose concept stage hit a typed rule rejection (zero concept rows,
 *     quarantined)
 * @param quarantined {@code learning_unmapped} rows written in this invocation
 */
public record BackfillSummary(
    String runKey,
    int imported,
    Map<RejectionReason, Integer> rejected,
    int skipped,
    int mappingNotSealed,
    int noMappedTopic,
    int conceptStageRejected,
    int quarantined) {

  public BackfillSummary {
    Objects.requireNonNull(runKey, "runKey");
    EnumMap<RejectionReason, Integer> copy = new EnumMap<>(RejectionReason.class);
    for (RejectionReason r : RejectionReason.values()) {
      copy.put(r, 0);
    }
    copy.putAll(Objects.requireNonNull(rejected, "rejected"));
    rejected = Collections.unmodifiableMap(copy);
  }

  /** Total learners rejected, over every reason. */
  public int rejectedTotal() {
    return rejected.values().stream().mapToInt(Integer::intValue).sum();
  }

  public int rejected(RejectionReason reason) {
    return rejected.get(reason);
  }
}
