package dev.kpssos.platform.learning.store;

import dev.kpssos.platform.learning.port.StreamWatermark;
import java.time.Instant;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Backfill runs and per-learner checkpoints ({@code learning.learning_backfill_run} + {@code
 * learning.learning_backfill_checkpoint}, WAVE7_EXECUTION_BRIEF §2 T2 item 7). Every learner the backfill did not import
 * is recorded {@code rejected} with its reason, so the reconciliation can classify it {@code NOT_COMPARED}. The shadow
 * opens a learner's stream at its latest completed checkpoint's {@code learningFactStream} position. Implemented by
 * W7-E.
 */
public interface BackfillCheckpointStore {

  enum RunStatus {
    IN_PROGRESS,
    COMPLETED
  }

  enum CheckpointStatus {
    IN_PROGRESS,
    COMPLETED,
    REJECTED
  }

  /** Why a learner was not imported (V019 CHECK). */
  enum RejectionReason {
    NO_BASELINE,
    ELIGIBILITY_NOT_ESTABLISHED,
    INELIGIBLE,
    INTEGRITY_VIOLATION
  }

  record RunRow(String runKey, RunStatus status, int importedCount, int rejectedCount, Instant startedAt, Instant updatedAt, Instant completedAt) {
    public RunRow {
      StoreValues.token(runKey, 200, "runKey");
      Objects.requireNonNull(status, "status");
      if (importedCount < 0 || rejectedCount < 0) {
        throw new IllegalArgumentException("counts are never negative");
      }
      Objects.requireNonNull(startedAt, "startedAt");
      Objects.requireNonNull(updatedAt, "updatedAt");
      if ((status == RunStatus.COMPLETED) != (completedAt != null)) {
        throw new IllegalArgumentException("completedAt is present iff the run completed");
      }
    }
  }

  record CheckpointRow(
      String runKey,
      UUID userId,
      CheckpointStatus status,
      RejectionReason rejectionReason,
      StreamWatermark watermark,
      Instant startedAt,
      Instant updatedAt,
      Instant completedAt) {
    public CheckpointRow {
      StoreValues.token(runKey, 200, "runKey");
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(status, "status");
      if ((status == CheckpointStatus.REJECTED) != (rejectionReason != null)) {
        throw new IllegalArgumentException("rejectionReason is present iff the checkpoint is rejected");
      }
      Objects.requireNonNull(watermark, "watermark");
      Objects.requireNonNull(startedAt, "startedAt");
      Objects.requireNonNull(updatedAt, "updatedAt");
      if ((status == CheckpointStatus.COMPLETED) != (completedAt != null)) {
        throw new IllegalArgumentException("completedAt is present iff the checkpoint completed");
      }
    }
  }

  /** Starts a run, or returns the existing run of that key unchanged (restartable). */
  RunRow startOrResumeRun(String runKey, Instant now);

  /** Marks a run completed with its final counts. */
  RunRow completeRun(String runKey, int importedCount, int rejectedCount, Instant now);

  Optional<RunRow> run(String runKey);

  /** Opens (or resumes) a learner's checkpoint {@code in_progress} at the watermark of its baseline page. */
  CheckpointRow beginLearner(String runKey, UUID userId, StreamWatermark watermark, Instant now);

  /** Marks a learner's checkpoint completed. */
  CheckpointRow completeLearner(String runKey, UUID userId, Instant now);

  /** Records a learner the run did not import, with its reason. */
  CheckpointRow rejectLearner(String runKey, UUID userId, RejectionReason reason, StreamWatermark watermark, Instant now);

  Optional<CheckpointRow> checkpoint(String runKey, UUID userId);

  /**
   * The learner's latest completed checkpoint: the highest {@code learningFactStream} position, then the latest {@code
   * completed_at}, then the run key — the same rule {@code learning_shadow_open_cursor} uses.
   */
  Optional<CheckpointRow> latestCompleted(UUID userId);
}
