package dev.kpssos.platform.assessment.parity;

import dev.kpssos.platform.assessment.backfill.HistoricalBackfillStore;
import dev.kpssos.platform.assessment.domain.history.HistoricalResultRecord;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Read-only port over the Assessment datastore for W9-R parity reconciliation (WAVE9_EXECUTION_BRIEF §4 W9-R).
 *
 * <p>Reads H's checkpoint ({@code backfill_checkpoint}), per-user import watermarks ({@code backfill_user_watermark}),
 * and the stored {@code MIGRATION_BASELINE} results with their sections and topics. Never writes any business row.
 */
public interface AssessmentParityStore {

  /** Stored {@code MIGRATION_BASELINE} result plus its provenance metadata. */
  record StoredBaselineResult(
      HistoricalResultRecord record,
      UUID preparationId,
      UUID examVersionId,
      UUID attemptId,
      long sourceWatermark,
      Instant migratedAt) {

    public StoredBaselineResult {
      Objects.requireNonNull(record, "record");
      Objects.requireNonNull(preparationId, "preparationId");
      Objects.requireNonNull(examVersionId, "examVersionId");
    }
  }

  /** Checkpoint row for {@code runKey}, if any. */
  Optional<HistoricalBackfillStore.Checkpoint> checkpoint(String runKey);

  /** Map of {@code userId -> source_watermark} from {@code backfill_user_watermark}. */
  Map<UUID, Long> importedUserWatermarks();

  /** Distinct {@code user_id}s that currently hold at least one {@code MIGRATION_BASELINE} result row. */
  Set<UUID> baselineResultUsers();

  /** All stored {@code MIGRATION_BASELINE} results (with sections and topics) for {@code userId}. */
  List<StoredBaselineResult> baselineResultsOf(UUID userId);
}
