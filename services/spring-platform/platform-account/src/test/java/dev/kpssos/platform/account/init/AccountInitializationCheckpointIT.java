package dev.kpssos.platform.account.init;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the durable initialization checkpoint (V005). CAS advance, one-way
 * completion, and the structural guarantee that the committed index can never move past
 * effects that did not commit.
 */
class AccountInitializationCheckpointIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource backfill;
  private PostgresAccountInitializationStore store;
  private JdbcClient admin;

  private final EnumerationValidator validator = new EnumerationValidator(EnumerationBounds.small());

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    backfill = p.backfillDataSource();
    store = new PostgresAccountInitializationStore(backfill.dataSource());
    admin = JdbcClient.create(p.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (p != null) {
      p.close();
    }
  }

  private ValidatedEnumeration view(int count, int pageSize) {
    return validator.validate(
        SyntheticIdentityEnumeration.eligible(count), pageSize, EnumerationValidator.ContradictionPolicy.FAIL_CLOSED);
  }

  private long standingRows() {
    return admin.sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing").query(Long.class).single();
  }

  @Test
  void advanceIsAMonotonicCasThatFencesAStaleExpectedIndex() {
    BatchId batch = BatchId.of("cas-advance");
    ValidatedEnumeration view = view(6, 2);
    store.begin(batch, view);

    store.applyChunk(batch, 0, view.identities().subList(0, 2), "w2c-init");
    assertThat(store.find(batch).orElseThrow().lastCommittedIndex()).isEqualTo(2);

    // A worker still on index 0 cannot advance.
    assertThatThrownBy(() -> store.applyChunk(batch, 0, view.identities().subList(0, 2), "w2c-init"))
        .isInstanceOfSatisfying(
            AccountInitializationConflictException.class,
            e -> assertThat(e.kind()).isEqualTo(AccountInitializationConflictException.Kind.STALE_WORKER));

    assertThat(store.find(batch).orElseThrow().lastCommittedIndex()).isEqualTo(2);
  }

  @Test
  void theCheckpointCannotAdvancePastEffectsThatDidNotCommit() {
    BatchId batch = BatchId.of("no-lie-advance");
    ValidatedEnumeration view = view(4, 4);
    store.begin(batch, view);

    // A direct advance that claims a larger index than its processed-count deltas account for
    // is refused by the SECURITY DEFINER primitive (delta sum must equal the index advance).
    assertThatThrownBy(
            () ->
                backfill
                    .jdbc()
                    .sql("SELECT account_lifecycle.advance_initialization_checkpoint(?, 0, 4, 1, 0)")
                    .param(batch.value())
                    .query()
                    .listOfRows())
        .hasStackTraceContaining("invalid initialization checkpoint advance");

    AccountInitializationCheckpoint checkpoint = store.find(batch).orElseThrow();
    assertThat(checkpoint.lastCommittedIndex()).isZero();
    assertThat(checkpoint.processedEligible()).isZero();
    assertThat(standingRows()).isZero();
  }

  @Test
  void aChunkTransactionThatFailsAfterBootstrapLeavesNoPartialEffect() {
    BatchId batch = BatchId.of("atomic-chunk");
    ValidatedEnumeration view = view(4, 2);
    store.begin(batch, view);

    // applyChunk with an expected index that does NOT match: the bootstraps in the same tx
    // roll back with the failed advance.
    assertThatThrownBy(() -> store.applyChunk(batch, 2, view.identities().subList(0, 2), "w2c-init"))
        .isInstanceOf(AccountInitializationConflictException.class);

    assertThat(standingRows()).as("the chunk's bootstraps rolled back with the failed advance").isZero();
    assertThat(store.find(batch).orElseThrow().lastCommittedIndex()).isZero();
  }

  @Test
  void completionIsOneWayAndRequiresEveryIdentityProcessed() {
    BatchId batch = BatchId.of("one-way-complete");
    ValidatedEnumeration view = view(4, 2);
    store.begin(batch, view);
    store.applyChunk(batch, 0, view.identities().subList(0, 2), "w2c-init");

    // cannot complete before the full traversal is committed
    assertThatThrownBy(() -> store.complete(batch, 2))
        .isInstanceOf(AccountInitializationConflictException.class);

    store.applyChunk(batch, 2, view.identities().subList(2, 4), "w2c-init");
    AccountInitializationCheckpoint done = store.complete(batch, 4);
    assertThat(done.isComplete()).isTrue();

    // a completed batch cannot be reopened, advanced or deleted — by any path
    assertThatThrownBy(
            () ->
                admin
                    .sql(
                        "UPDATE account_lifecycle.account_initialization_checkpoint"
                            + " SET status = 'in_progress' WHERE batch_id = ?")
                    .param(batch.value())
                    .update())
        .hasStackTraceContaining("cannot be reopened");
    assertThatThrownBy(
            () ->
                admin
                    .sql("DELETE FROM account_lifecycle.account_initialization_checkpoint WHERE batch_id = ?")
                    .param(batch.value())
                    .update())
        .hasStackTraceContaining("not deletable");

    // a response-loss replay of complete() at the same boundary is idempotent
    assertThat(store.complete(batch, 4).isComplete()).isTrue();
  }

  @Test
  void progressCannotRegressEvenByAPrivilegedPath() {
    BatchId batch = BatchId.of("no-regress");
    ValidatedEnumeration view = view(6, 3);
    store.begin(batch, view);
    store.applyChunk(batch, 0, view.identities().subList(0, 3), "w2c-init");

    assertThatThrownBy(
            () ->
                admin
                    .sql(
                        "UPDATE account_lifecycle.account_initialization_checkpoint"
                            + " SET last_committed_index = 1, processed_eligible = 1 WHERE batch_id = ?")
                    .param(batch.value())
                    .update())
        .hasStackTraceContaining("cannot regress");
  }

  @Test
  void beginBindsToTheValidatedViewAndResumesOnlyWithAMatchingDigest() {
    BatchId batch = BatchId.of("digest-bind");
    ValidatedEnumeration view = view(6, 2);
    AccountInitializationCheckpoint fresh = store.begin(batch, view);
    assertThat(fresh.lastCommittedIndex()).isZero();
    assertThat(fresh.sourceViewToken()).isEqualTo(view.sourceViewToken());

    // same digest -> resumable
    assertThat(store.begin(batch, view).sourceViewToken()).isEqualTo(view.sourceViewToken());

    // different population -> drift, fail closed
    ValidatedEnumeration drifted = view(7, 2);
    assertThatThrownBy(() -> store.begin(batch, drifted))
        .isInstanceOfSatisfying(
            AccountInitializationConflictException.class,
            e -> assertThat(e.kind()).isEqualTo(AccountInitializationConflictException.Kind.SOURCE_VIEW_DRIFT));
  }

  @Test
  void reusingACompletedBatchIdForADifferentViewFailsClosed() {
    BatchId batch = BatchId.of("finalized-reuse");
    ValidatedEnumeration view = view(2, 2);
    store.begin(batch, view);
    store.applyChunk(batch, 0, view.identities(), "w2c-init");
    store.complete(batch, 2);

    ValidatedEnumeration different = view(5, 2);
    assertThatThrownBy(() -> store.begin(batch, different))
        .isInstanceOfSatisfying(
            AccountInitializationConflictException.class,
            e -> assertThat(e.kind()).isEqualTo(AccountInitializationConflictException.Kind.BATCH_ID_ALREADY_FINALIZED));
  }

  @Test
  void theCheckpointCounterInvariantIsDbEnforced() {
    BatchId batch = BatchId.of("counter-invariant");
    store.begin(batch, view(3, 3));
    assertThatThrownBy(
            () ->
                admin
                    .sql(
                        "UPDATE account_lifecycle.account_initialization_checkpoint"
                            + " SET processed_eligible = 5 WHERE batch_id = ?")
                    .param(batch.value())
                    .update())
        .hasStackTraceContaining("chk_aic_processed");
  }

  @Test
  void applyChunkNeverBootstrapsAProtectedIdentity() {
    BatchId batch = BatchId.of("chunk-protected");
    UUID eligible = SyntheticIdentityEnumeration.deterministicUuid(1);
    UUID terminated = SyntheticIdentityEnumeration.deterministicUuid(2);
    ValidatedEnumeration view =
        validator.validate(
            SyntheticIdentityEnumeration.builder().add(eligible, "active").add(terminated, "terminated").build(),
            10,
            EnumerationValidator.ContradictionPolicy.FAIL_CLOSED);
    store.begin(batch, view);
    AccountInitializationStore.ChunkResult result =
        store.applyChunk(batch, 0, view.identities(), "w2c-init");

    assertThat(result.eligibleBootstrapped()).isEqualTo(1);
    assertThat(result.excludedProtected()).isEqualTo(1);
    assertThat(
            admin
                .sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing WHERE user_id = ?::uuid")
                .param(terminated.toString())
                .query(Long.class)
                .single())
        .isZero();
  }
}
