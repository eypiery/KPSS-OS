package dev.kpssos.platform.planner.store;

import dev.kpssos.platform.planner.port.PlannerLegacyValues;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Backfill runs and per-learner checkpoints ({@code planner.planner_backfill_run} + {@code
 * planner.planner_backfill_checkpoint}, WAVE8_EXECUTION_BRIEF §2 T2 item 6). Every learner the backfill did not import is
 * recorded {@code rejected} with its reason, so the reconciliation can classify it {@code NOT_COMPARED}. The shadow opens
 * a learner's stream at its latest completed checkpoint's {@code plannerFactStream} position. Implemented by W8-E; runs
 * as the backfill role.
 */
public interface PlannerBackfillStore {

  enum RunStatus {
    IN_PROGRESS,
    COMPLETED
  }

  enum CheckpointStatus {
    IN_PROGRESS,
    COMPLETED,
    REJECTED
  }

  /** Why a learner was not imported (V020 CHECK). */
  enum RejectionReason {
    NO_BASELINE,
    ELIGIBILITY_NOT_ESTABLISHED,
    INELIGIBLE,
    INTEGRITY_VIOLATION
  }

  record RunRow(String runKey, RunStatus status, int importedCount, int rejectedCount, Instant startedAt, Instant updatedAt, Instant completedAt) {
    public RunRow {
      PlannerLegacyValues.requireToken(runKey, 200, "runKey");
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
      PlannerWatermark watermark,
      Instant startedAt,
      Instant updatedAt,
      Instant completedAt) {
    public CheckpointRow {
      PlannerLegacyValues.requireToken(runKey, 200, "runKey");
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
  CheckpointRow beginLearner(String runKey, UUID userId, PlannerWatermark watermark, Instant now);

  /** Marks a learner's checkpoint completed. */
  CheckpointRow completeLearner(String runKey, UUID userId, Instant now);

  /** Records a learner the run did not import, with its reason. */
  CheckpointRow rejectLearner(String runKey, UUID userId, RejectionReason reason, PlannerWatermark watermark, Instant now);

  Optional<CheckpointRow> checkpoint(String runKey, UUID userId);

  /** Every checkpoint of one run, ordered by user id. */
  List<CheckpointRow> checkpointsOf(String runKey);

  /**
   * The learner's latest completed checkpoint: the highest {@code plannerFactStream} position, then the latest {@code
   * completed_at}, then the run key — the same rule {@code planner_shadow_open_cursor} uses.
   */
  Optional<CheckpointRow> latestCompleted(UUID userId);
}
