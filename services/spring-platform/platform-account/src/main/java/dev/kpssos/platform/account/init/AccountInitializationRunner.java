package dev.kpssos.platform.account.init;

import dev.kpssos.platform.account.init.AccountInitializationStore.ChunkResult;
import dev.kpssos.platform.account.init.EnumerationValidator.ContradictionPolicy;
import java.util.List;

/**
 * The restartable existing-user initialization batch runner (MIGRATION_ROADMAP §M12.2 /
 * §M12.4 Stage 3 / §M32).
 *
 * <p>Canonical local flow:
 *
 * <ol>
 *   <li><b>validate</b> — one bounded full traversal of the authorized enumeration; every
 *       structural / contradiction problem fails closed HERE, before any DB mutation
 *       ({@link EnumerationValidator});
 *   <li><b>begin / resume</b> — {@code begin_initialization_batch} binds the batch to the
 *       validated view's digest; a resume against a drifted population fails closed;
 *   <li><b>apply</b> — the remaining validated identities in deterministic order, in
 *       page-sized chunks; each chunk atomically bootstraps its
 *       {@link EnumeratedClassification#BASELINE_ACTIVE} identities (reusing the W2-B
 *       {@code bootstrap_active_standing} primitive — protected identities are NEVER
 *       bootstrapped) and advances the checkpoint;
 *   <li><b>complete</b> — one-way; refuses unless every identity is processed.
 * </ol>
 *
 * <p>Idempotent and restartable at any point: a completed batch re-run is a no-op; an
 * interrupted batch resumes from {@code lastCommittedIndex} after re-deriving and re-binding
 * to the same validated view. A stale / concurrent worker fails closed and never regresses
 * the checkpoint.
 *
 * <p>W2-C ships no runtime trigger for this class — a future Stage-3 execution entrypoint
 * (not authorized now) constructs it with the real authorized-enumeration adapter.
 */
public final class AccountInitializationRunner {

  /** Short technical transition marker for the baseline bootstrap (clamped by the DB to ≤ 100). */
  static final String BOOTSTRAP_REASON = "w2c-init";

  private final AccountInitializationStore store;
  private final EnumerationValidator validator;
  private final AccountInitializationTelemetry telemetry;

  public AccountInitializationRunner(
      AccountInitializationStore store, EnumerationBounds bounds, AccountInitializationTelemetry telemetry) {
    this.store = store;
    this.validator = new EnumerationValidator(bounds);
    this.telemetry = telemetry;
  }

  public AccountInitializationOutcome run(
      BatchId batchId, AuthorizedIdentityEnumeration source, int pageSize) {

    ValidatedEnumeration view;
    try {
      view = validator.validate(source, pageSize, ContradictionPolicy.FAIL_CLOSED);
    } catch (EnumerationValidationException rejected) {
      telemetry.rejected(
          rejected.kind() == EnumerationValidationException.Kind.CONTRADICTORY_CLASSIFICATION
              ? "contradiction"
              : "malformed_enumeration");
      throw rejected;
    }

    AccountInitializationCheckpoint checkpoint;
    try {
      checkpoint = store.begin(batchId, view);
    } catch (AccountInitializationConflictException conflict) {
      telemetry.rejected(
          conflict.kind() == AccountInitializationConflictException.Kind.SOURCE_VIEW_DRIFT
              ? "source_drift"
              : "batch_id_reuse");
      throw conflict;
    }

    if (checkpoint.isComplete()) {
      telemetry.batchOutcome("already_complete", 0, 0);
      return new AccountInitializationOutcome(
          batchId, true, false, view.totalCount(), view.eligibleCount(), view.excludedCount(), 0, 0, 0);
    }

    boolean resumed = checkpoint.lastCommittedIndex() > 0;
    telemetry.batchOutcome(resumed ? "resumed" : "started", 0, 0);

    List<EnumeratedIdentity> identities = view.identities();
    long index = checkpoint.lastCommittedIndex();
    long eligibleThisRun = 0;
    long excludedThisRun = 0;
    int chunks = 0;

    while (index < identities.size()) {
      int from = Math.toIntExact(index);
      int to = Math.min(identities.size(), from + pageSize);
      List<EnumeratedIdentity> chunk = identities.subList(from, to);

      ChunkResult result;
      try {
        result = store.applyChunk(batchId, index, chunk, BOOTSTRAP_REASON);
      } catch (AccountInitializationConflictException stale) {
        telemetry.rejected("stale_worker");
        throw stale;
      }

      telemetry.identitiesProcessed(result.eligibleBootstrapped(), result.excludedProtected());
      eligibleThisRun += result.eligibleBootstrapped();
      excludedThisRun += result.excludedProtected();
      index = result.newIndex();
      chunks++;
    }

    AccountInitializationCheckpoint done;
    try {
      done = store.complete(batchId, index);
    } catch (AccountInitializationConflictException stale) {
      telemetry.rejected("stale_worker");
      throw stale;
    }

    telemetry.batchOutcome("completed", eligibleThisRun, excludedThisRun);
    return new AccountInitializationOutcome(
        batchId,
        false,
        resumed,
        done.totalIdentities(),
        done.eligibleIdentities(),
        done.excludedIdentities(),
        eligibleThisRun,
        excludedThisRun,
        chunks);
  }
}
