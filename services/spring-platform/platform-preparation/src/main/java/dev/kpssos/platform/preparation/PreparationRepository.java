package dev.kpssos.platform.preparation;

import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * The Preparation persistence port. Every implementation owns the {@code preparation} schema
 * exclusively — no cross-domain table, no cross-domain FK, no other context's repository (§M28).
 */
public interface PreparationRepository {

  Optional<Preparation> findById(UUID id);

  /** Every Preparation the user owns, oldest first — a user may own many. */
  List<Preparation> findByUser(UUID userId);

  /** The user's raw selected pointer, if any. */
  Optional<UUID> findSelectedPreparationId(UUID userId);

  /** The Preparation the user's pointer targets, joined within this schema; empty if no pointer. */
  Optional<Preparation> findSelectedPreparation(UUID userId);

  /** The {@code legacy_user -> preparation_id} compatibility mapping, if the user was migrated. */
  Optional<UUID> findMigratedPreparationId(UUID userId);

  /** Number of {@code migration_baseline} Preparations recorded from {@code migratedFrom}. */
  long countBaselines(String migratedFrom);

  Optional<BaselineCheckpoint> findCheckpoint(String runKey);

  /**
   * The persisted migration evidence for ONE learner, read in a single consistent snapshot so a concurrent
   * baseline commit can never produce a torn read that looks like corruption (W4-C). It is raw evidence only —
   * the verdict (absent / valid / contradictory) belongs to {@link MigratedBaselinePreparationQuery}. Read-only;
   * never creates, repairs or selects anything.
   */
  BaselineEvidence findBaselineEvidence(UUID userId);

  /**
   * Persists a NEW user-created Preparation and appends exactly one outbox row for {@code
   * createdEvent} in ONE local transaction (state mutation + outbox record, §M9.3).
   *
   * @throws PreparationAlreadyExistsException if the id is already taken
   */
  void createUserPreparation(Preparation preparation, OutboxEnvelope createdEvent);

  /**
   * Points the user's selection at {@code preparationId}, creating the pointer if absent. Never
   * touches any Preparation row.
   *
   * @throws SelectionRejectedException if that Preparation does not exist or is not the user's
   */
  void select(UUID userId, UUID preparationId, Instant at);

  /**
   * Starts a baseline run, or resumes an interrupted one.
   *
   * @return the cursor to continue after, or {@code null} to start from the first learner
   */
  UUID startOrResumeCheckpoint(String runKey, Instant now);

  /**
   * Applies one bounded batch in ONE transaction: for every candidate either records the baseline
   * (Preparation + compatibility map + selected pointer if the user has none + PreparationCreated
   * outbox row), or confirms an identical existing baseline as a no-op — and advances the
   * checkpoint to {@code cursorAfterBatch}. A conflicting existing state throws {@link
   * BaselineConflictException} and rolls the WHOLE batch back.
   */
  BaselineBatchOutcome applyBaselineBatch(String runKey, List<BaselineCandidate> candidates, UUID cursorAfterBatch, Instant now);

  /** Marks the run completed. */
  void completeCheckpoint(String runKey, Instant now);

  /** A baseline Preparation and the event to publish if (and only if) it is newly created. */
  record BaselineCandidate(Preparation preparation, OutboxEnvelope createdEvent) {}

  record BaselineBatchOutcome(int created, int alreadyMigrated, int pointersRepaired) {}

  /** The {@code legacy_user_preparation_map} row, raw. */
  record MapRecord(UUID userId, UUID preparationId, String origin, String migratedFrom) {}

  /** A {@code preparation.preparation} row, raw (unvalidated strings, so a corrupt row can be judged rather than rejected on load). */
  record PreparationRecord(
      UUID id, UUID userId, UUID examVersionId, UUID curriculumVersionId, String origin, Instant migratedAt, String migratedFrom) {}

  /**
   * One learner's migration evidence: the compatibility-map row (if any), every {@code migration_baseline} Preparation the
   * learner owns, and the Preparation the map points at (any owner, any origin — so a map aimed at the wrong row is visible).
   */
  record BaselineEvidence(Optional<MapRecord> map, List<PreparationRecord> baselinePreparations, Optional<PreparationRecord> mappedPreparation) {}

  /** The persisted cursor of a baseline run. */
  record BaselineCheckpoint(
      String runKey, UUID lastUserId, long processedCount, boolean completed, Instant startedAt, Instant updatedAt, Instant completedAt) {}
}
