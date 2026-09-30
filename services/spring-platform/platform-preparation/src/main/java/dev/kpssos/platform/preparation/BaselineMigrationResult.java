package dev.kpssos.platform.preparation;

import java.util.UUID;

/**
 * The outcome of one {@link BaselineMigrationService#run} invocation.
 *
 * @param learnersProcessed distinct confirmed learners handled by THIS invocation
 * @param created baseline Preparations newly created (one PreparationCreated event each)
 * @param alreadyMigrated learners whose identical baseline already existed (idempotent no-op)
 * @param pointersRepaired already-migrated learners that had no selected pointer and got one; an
 *     existing pointer is never moved
 * @param duplicatesSkipped back-to-back repeats of a learner the source emitted, skipped
 * @param batches batches committed by this invocation
 * @param completed true iff the source was exhausted and the run marked completed; false when the
 *     invocation stopped at its batch bound and can be resumed
 * @param lastUserId the checkpoint cursor after this invocation, or null if nothing was processed
 */
public record BaselineMigrationResult(
    long learnersProcessed,
    long created,
    long alreadyMigrated,
    long pointersRepaired,
    long duplicatesSkipped,
    int batches,
    boolean completed,
    UUID lastUserId) {}
