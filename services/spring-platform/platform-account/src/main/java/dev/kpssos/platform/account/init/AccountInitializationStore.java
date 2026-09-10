package dev.kpssos.platform.account.init;

import java.util.List;
import java.util.Optional;

/**
 * The W2-C persistence port. Deliberately narrow: begin/resume a batch, apply one page/chunk
 * atomically, complete once. There is no raw checkpoint write, no {@code delete}, no
 * standing-mutation path other than the reused W2-B {@code bootstrap_active_standing}
 * primitive.
 */
public interface AccountInitializationStore {

  /**
   * Begin a new batch, or resume an existing one — bound to the validated enumeration view by
   * its digest.
   *
   * @throws AccountInitializationConflictException {@code SOURCE_VIEW_DRIFT} when an
   *     in-progress batch's persisted view token differs from {@code view}'s;
   *     {@code BATCH_ID_ALREADY_FINALIZED} when a completed batch id is reused for a different
   *     view.
   */
  AccountInitializationCheckpoint begin(BatchId batchId, ValidatedEnumeration view);

  /**
   * Apply one contiguous chunk in ONE transaction: {@code bootstrap_active_standing} for each
   * {@link EnumeratedClassification#BASELINE_ACTIVE} identity (protected identities are never
   * bootstrapped), then advance the checkpoint by exactly {@code chunk.size()} — commit or
   * roll back together.
   *
   * @param expectedIndex the {@code lastCommittedIndex} this worker last observed (CAS fence)
   * @throws AccountInitializationConflictException {@code STALE_WORKER} when another worker
   *     advanced the checkpoint first — no partial effect is left behind
   */
  ChunkResult applyChunk(BatchId batchId, long expectedIndex, List<EnumeratedIdentity> chunk, String reason);

  /**
   * Finalize the batch. One-way; refuses unless every identity is processed.
   *
   * @throws AccountInitializationConflictException {@code STALE_WORKER} on any index mismatch
   */
  AccountInitializationCheckpoint complete(BatchId batchId, long expectedIndex);

  Optional<AccountInitializationCheckpoint> find(BatchId batchId);

  /** The per-chunk outcome. {@code eligibleBootstrapped + excludedProtected == chunk.size()}. */
  record ChunkResult(long newIndex, long eligibleBootstrapped, long excludedProtected) {}
}
