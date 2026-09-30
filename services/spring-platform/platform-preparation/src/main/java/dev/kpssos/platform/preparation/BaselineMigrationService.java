package dev.kpssos.platform.preparation;

import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * The deterministic, idempotent, restartable LOCAL baseline migration (MIGRATION_ROADMAP §M13.4):
 * for each confirmed learner, create exactly ONE {@code migration_baseline} Preparation pinned to
 * the accepted KPSS ExamVersion + CurriculumVersion v1, record the {@code legacy_user ->
 * preparation_id} mapping, and set the selected pointer — never more.
 *
 * <ul>
 *   <li><b>Deterministic:</b> {@code preparation_id} comes from {@link PreparationIdentity}; the
 *       enumeration order of the source cannot change any id.
 *   <li><b>Idempotent:</b> an identical existing baseline is a no-op; a duplicate learner in the
 *       source changes nothing; a repeat run changes nothing (and never moves a pointer the user
 *       has since switched).
 *   <li><b>Restartable:</b> a checkpoint cursor is advanced in the SAME transaction as each
 *       bounded batch; an interrupted run resumes after the last committed learner.
 *   <li><b>Fail closed:</b> conflicting existing state, or a misbehaving source, aborts with no
 *       partial batch and no overwrite.
 *   <li><b>No fabrication:</b> no learner without state evidence ({@link ConfirmedLearner}), no
 *       second Preparation, no invented history. The migration writes to NO other context and
 *       moves NO Learning-owned data (§M18.3 / M19 / M20 are a later wave).
 * </ul>
 *
 * <p>NON-AUTHORITATIVE and LOCAL: no provider connection, no production enumeration. The learner
 * source is a port the caller supplies.
 */
public final class BaselineMigrationService {

  /** Upper bound on one batch (one transaction). */
  public static final int MAX_BATCH_SIZE = 500;

  private final PreparationRepository repository;
  private final BaselineTarget target;
  private final Clock clock;

  public BaselineMigrationService(PreparationRepository repository, BaselineTarget target, Clock clock) {
    this.repository = repository;
    this.target = target;
    this.clock = clock;
  }

  public BaselineMigrationResult run(LegacyLearnerSource source, int batchSize) {
    return run(source, batchSize, Integer.MAX_VALUE);
  }

  /**
   * @param batchSize learners per transaction, {@code 1..}{@link #MAX_BATCH_SIZE}
   * @param maxBatches stop after this many batches WITHOUT completing the run; a later call resumes
   * @throws BaselineConflictException on conflicting existing state (the batch rolls back)
   * @throws LegacyLearnerSourceContractException if the source breaks its paging contract
   */
  public BaselineMigrationResult run(LegacyLearnerSource source, int batchSize, int maxBatches) {
    if (source == null) throw new IllegalArgumentException("source is required");
    if (batchSize < 1 || batchSize > MAX_BATCH_SIZE) {
      throw new IllegalArgumentException("batchSize must be between 1 and " + MAX_BATCH_SIZE);
    }
    if (maxBatches < 1) throw new IllegalArgumentException("maxBatches must be >= 1");

    String runKey = target.migratedFrom();
    UUID cursor = repository.startOrResumeCheckpoint(runKey, now());

    long processed = 0;
    long created = 0;
    long alreadyMigrated = 0;
    long repaired = 0;
    long duplicates = 0;
    int batches = 0;
    UUID last = null;

    while (true) {
      if (batches >= maxBatches) {
        return new BaselineMigrationResult(processed, created, alreadyMigrated, repaired, duplicates, batches, false, last);
      }

      LearnerPager.Page page = LearnerPager.next(source, cursor, batchSize);
      if (page.exhausted()) {
        repository.completeCheckpoint(runKey, now());
        return new BaselineMigrationResult(processed, created, alreadyMigrated, repaired, duplicates, batches, true, last);
      }
      duplicates += page.duplicatesSkipped();
      List<ConfirmedLearner> unique = page.learners();

      Instant now = now();
      List<PreparationRepository.BaselineCandidate> candidates = new ArrayList<>(unique.size());
      for (ConfirmedLearner learner : unique) {
        Preparation baseline =
            Preparation.migrationBaseline(
                target.baselinePreparationId(learner.userId()),
                learner.userId(),
                target.examVersionId(),
                target.curriculumVersionId(),
                now,
                target.migratedFrom());
        // correlationId = the run key, a root fact (causationId null)
        OutboxEnvelope event = PreparationEvents.created(baseline, target.migratedFrom(), now);
        candidates.add(new PreparationRepository.BaselineCandidate(baseline, event));
      }

      UUID cursorAfterBatch = unique.get(unique.size() - 1).userId();
      PreparationRepository.BaselineBatchOutcome outcome = repository.applyBaselineBatch(runKey, candidates, cursorAfterBatch, now);

      processed += unique.size();
      created += outcome.created();
      alreadyMigrated += outcome.alreadyMigrated();
      repaired += outcome.pointersRepaired();
      batches++;
      cursor = cursorAfterBatch;
      last = cursorAfterBatch;
    }
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }
}
