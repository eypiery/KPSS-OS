package dev.kpssos.platform.account.init;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the restartable existing-user initialization batch runner
 * (MIGRATION_ROADMAP §M12.2 / §M12.4 Stage 3). Deterministic synthetic enumeration only — NO
 * Supabase, NO {@code service_role}, NO real identity.
 *
 * <p>Adversarial enumeration failures assert DURABLE DB STATE (no standing / transition /
 * checkpoint effect), not merely an exception type.
 */
class AccountInitializationRunnerIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource backfill;
  private PostgresAccountInitializationStore store;
  private AccountInitializationRunner runner;
  private JdbcClient admin;

  private static final AccountInitializationTelemetry TELEMETRY =
      new AccountInitializationTelemetry(OpenTelemetry.noop(), TestLoggers.noop());

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    backfill = p.backfillDataSource();
    store = new PostgresAccountInitializationStore(backfill.dataSource());
    runner = new AccountInitializationRunner(store, EnumerationBounds.small(), TELEMETRY);
    admin = JdbcClient.create(p.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (p != null) {
      p.close();
    }
  }

  // ---- helpers ----------------------------------------------------------------

  private long standingRows() {
    return admin.sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing").query(Long.class).single();
  }

  private long transitionRows() {
    return admin
        .sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition")
        .query(Long.class)
        .single();
  }

  private long transitionsFor(UUID user) {
    return admin
        .sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition WHERE user_id = ?::uuid")
        .param(user.toString())
        .query(Long.class)
        .single();
  }

  private Optional<String> standingOf(UUID user) {
    return admin
        .sql("SELECT standing FROM account_lifecycle.account_standing WHERE user_id = ?::uuid")
        .param(user.toString())
        .query(String.class)
        .optional();
  }

  private void seedStanding(UUID user, String standing, long version) {
    admin
        .sql(
            "INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version)"
                + " VALUES (?::uuid, ?, ?)")
        .params(user.toString(), standing, version)
        .update();
  }

  private long checkpointIndex(BatchId batchId) {
    return store.find(batchId).orElseThrow().lastCommittedIndex();
  }

  private void assertNoAccountEffect(BatchId batchId) {
    assertThat(standingRows()).as("no standing row was written").isZero();
    assertThat(transitionRows()).as("no audit row was written").isZero();
    assertThat(store.find(batchId)).as("no checkpoint row was created").isEmpty();
  }

  // ---- matrix ---------------------------------------------------------------

  @Test // 1
  void emptyEnumerationCompletesSafely() {
    BatchId batch = BatchId.of("empty-run");
    AccountInitializationOutcome outcome = runner.run(batch, SyntheticIdentityEnumeration.eligible(0), 10);

    assertThat(outcome.totalIdentities()).isZero();
    assertThat(standingRows()).isZero();
    assertThat(store.find(batch).orElseThrow().isComplete()).isTrue();
  }

  @Test // 2
  void oneEligibleIdentityBecomesActiveAtZeroWithExactlyOneAuditFact() {
    UUID user = SyntheticIdentityEnumeration.deterministicUuid(1);
    BatchId batch = BatchId.of("single-eligible");
    runner.run(batch, SyntheticIdentityEnumeration.builder().add(user, "active").build(), 10);

    assertThat(standingOf(user)).contains("active");
    assertThat(transitionsFor(user)).isEqualTo(1);
    assertThat(
            admin
                .sql("SELECT status_version FROM account_lifecycle.account_standing WHERE user_id = ?::uuid")
                .param(user.toString())
                .query(Long.class)
                .single())
        .isZero();
  }

  @Test // 3
  void multipleEligibleIdentitiesAcrossMultiplePagesAreAllInitialized() {
    BatchId batch = BatchId.of("multi-page");
    AccountInitializationOutcome outcome = runner.run(batch, SyntheticIdentityEnumeration.eligible(5), 2);

    assertThat(outcome.chunksCommittedThisRun()).isEqualTo(3);
    assertThat(standingRows()).isEqualTo(5);
    assertThat(transitionRows()).isEqualTo(5);
    assertThat(store.find(batch).orElseThrow().isComplete()).isTrue();
  }

  @Test // 4 + 6
  void restartAfterACommittedPageResumesWithoutDuplicatingEarlierEffects() {
    BatchId batch = BatchId.of("resume-run");
    SyntheticIdentityEnumeration source = SyntheticIdentityEnumeration.eligible(6);
    EnumerationValidator validator = new EnumerationValidator(EnumerationBounds.small());
    ValidatedEnumeration view = validator.validate(source, 2, EnumerationValidator.ContradictionPolicy.FAIL_CLOSED);

    // Commit the first page as if a prior process had crashed straight after.
    store.begin(batch, view);
    store.applyChunk(batch, 0, view.identities().subList(0, 2), AccountInitializationRunner.BOOTSTRAP_REASON);
    assertThat(standingRows()).isEqualTo(2);

    AccountInitializationOutcome outcome = runner.run(batch, SyntheticIdentityEnumeration.eligible(6), 2);

    assertThat(outcome.resumed()).isTrue();
    assertThat(standingRows()).isEqualTo(6);
    assertThat(transitionRows()).isEqualTo(6); // exactly one audit fact per identity — no duplicates
    assertThat(store.find(batch).orElseThrow().isComplete()).isTrue();
  }

  @Test // 5
  void rerunningACompletedBatchIsAnImmutableNoOp() {
    BatchId batch = BatchId.of("completed-rerun");
    runner.run(batch, SyntheticIdentityEnumeration.eligible(4), 2);
    long standingBefore = standingRows();
    long transitionsBefore = transitionRows();

    AccountInitializationOutcome second = runner.run(batch, SyntheticIdentityEnumeration.eligible(4), 2);

    assertThat(second.alreadyComplete()).isTrue();
    assertThat(standingRows()).isEqualTo(standingBefore);
    assertThat(transitionRows()).isEqualTo(transitionsBefore);
  }

  @Test // 7
  void anIncompleteBatchWithAChangedSourceViewFailsClosedBeforeNewMutation() {
    BatchId batch = BatchId.of("drift-run");
    SyntheticIdentityEnumeration original = SyntheticIdentityEnumeration.eligible(6);
    EnumerationValidator validator = new EnumerationValidator(EnumerationBounds.small());
    ValidatedEnumeration view = validator.validate(original, 2, EnumerationValidator.ContradictionPolicy.FAIL_CLOSED);
    store.begin(batch, view);
    store.applyChunk(batch, 0, view.identities().subList(0, 2), AccountInitializationRunner.BOOTSTRAP_REASON);

    long standingAfterPartial = standingRows();
    long transitionsAfterPartial = transitionRows();

    // A materially different population under the same batch id.
    assertThatThrownBy(() -> runner.run(batch, SyntheticIdentityEnumeration.eligible(9), 2))
        .isInstanceOfSatisfying(
            AccountInitializationConflictException.class,
            e -> assertThat(e.kind()).isEqualTo(AccountInitializationConflictException.Kind.SOURCE_VIEW_DRIFT));

    assertThat(standingRows()).as("no NEW standing effect").isEqualTo(standingAfterPartial);
    assertThat(transitionRows()).isEqualTo(transitionsAfterPartial);
    AccountInitializationCheckpoint checkpoint = store.find(batch).orElseThrow();
    assertThat(checkpoint.lastCommittedIndex()).isEqualTo(2);
    assertThat(checkpoint.isComplete()).isFalse();
  }

  @Test // 8
  void twoWorkersOnOneBatchCannotRegressTheCheckpointOrDoubleTheEffects() {
    BatchId batch = BatchId.of("two-workers");
    SyntheticIdentityEnumeration source = SyntheticIdentityEnumeration.eligible(6);
    EnumerationValidator validator = new EnumerationValidator(EnumerationBounds.small());
    ValidatedEnumeration view = validator.validate(source, 2, EnumerationValidator.ContradictionPolicy.FAIL_CLOSED);

    PostgresAccountInitializationStore workerA = store;
    PostgresAccountInitializationStore workerB =
        new PostgresAccountInitializationStore(p.backfillDataSource().dataSource());

    workerA.begin(batch, view);
    workerB.begin(batch, view);

    workerA.applyChunk(batch, 0, view.identities().subList(0, 2), AccountInitializationRunner.BOOTSTRAP_REASON);

    assertThatThrownBy(
            () ->
                workerB.applyChunk(
                    batch, 0, view.identities().subList(0, 2), AccountInitializationRunner.BOOTSTRAP_REASON))
        .isInstanceOfSatisfying(
            AccountInitializationConflictException.class,
            e -> assertThat(e.kind()).isEqualTo(AccountInitializationConflictException.Kind.STALE_WORKER));

    assertThat(checkpointIndex(batch)).isEqualTo(2);
    assertThat(standingRows()).isEqualTo(2);
    assertThat(transitionRows()).isEqualTo(2);
  }

  @Test // 9
  void aDuplicateIdenticalIdentityYieldsOneStandingAndOneAudit() {
    UUID user = SyntheticIdentityEnumeration.deterministicUuid(3);
    BatchId batch = BatchId.of("duplicate-identity");
    runner.run(
        batch,
        SyntheticIdentityEnumeration.builder().add(user, "active").add(user, "active").build(),
        10);

    assertThat(standingRows()).isEqualTo(1);
    assertThat(transitionsFor(user)).isEqualTo(1);
  }

  @Test // 10
  void aConflictingClassificationForOneSubjectFailsClosedBeforeAnyMutation() {
    UUID user = SyntheticIdentityEnumeration.deterministicUuid(4);
    BatchId batch = BatchId.of("conflicting-identity");

    assertThatThrownBy(
            () ->
                runner.run(
                    batch,
                    SyntheticIdentityEnumeration.builder().add(user, "active").add(user, "terminated").build(),
                    10))
        .isInstanceOfSatisfying(
            EnumerationValidationException.class,
            e -> assertThat(e.kind()).isEqualTo(EnumerationValidationException.Kind.CONTRADICTORY_CLASSIFICATION));

    assertNoAccountEffect(batch);
  }

  @Test // 11
  void aSourcePendingDeletionIdentityIsNeverActiveBootstrapped() {
    UUID eligible = SyntheticIdentityEnumeration.deterministicUuid(1);
    UUID pendingDeletion = SyntheticIdentityEnumeration.deterministicUuid(2);
    BatchId batch = BatchId.of("source-pending-deletion");

    AccountInitializationOutcome outcome =
        runner.run(
            batch,
            SyntheticIdentityEnumeration.builder()
                .add(eligible, "active")
                .add(pendingDeletion, "pending_deletion")
                .build(),
            10);

    assertThat(standingOf(eligible)).contains("active");
    assertThat(standingOf(pendingDeletion)).isEmpty();
    assertThat(outcome.eligibleIdentities()).isEqualTo(1);
    assertThat(outcome.excludedIdentities()).isEqualTo(1);
  }

  @Test // 12
  void aSourceTerminatedIdentityIsNeverActiveBootstrapped() {
    UUID eligible = SyntheticIdentityEnumeration.deterministicUuid(1);
    UUID terminated = SyntheticIdentityEnumeration.deterministicUuid(2);
    BatchId batch = BatchId.of("source-terminated");

    runner.run(
        batch,
        SyntheticIdentityEnumeration.builder().add(eligible, "active").add(terminated, "terminated").build(),
        10);

    assertThat(standingOf(eligible)).contains("active");
    assertThat(standingOf(terminated)).isEmpty();
  }

  @Test // 13
  void anExistingSuspendedStandingIsPreservedAgainstAnEligibleSource() {
    UUID user = SyntheticIdentityEnumeration.deterministicUuid(7);
    seedStanding(user, "suspended", 2);
    BatchId batch = BatchId.of("existing-suspended");

    runner.run(batch, SyntheticIdentityEnumeration.builder().add(user, "active").build(), 10);

    assertThat(standingOf(user)).contains("suspended");
    assertThat(transitionsFor(user)).as("no spurious transition for the preserved account").isZero();
  }

  @Test // 14
  void anExistingPendingDeletionStandingIsPreservedAgainstAnEligibleSource() {
    UUID user = SyntheticIdentityEnumeration.deterministicUuid(8);
    seedStanding(user, "pending_deletion", 3);
    BatchId batch = BatchId.of("existing-pending-deletion");

    runner.run(batch, SyntheticIdentityEnumeration.builder().add(user, "active").build(), 10);

    assertThat(standingOf(user)).contains("pending_deletion");
    assertThat(transitionsFor(user)).isZero();
  }

  @Test // 15
  void anExistingTerminatedStandingIsPreservedAgainstAnEligibleSource() {
    UUID user = SyntheticIdentityEnumeration.deterministicUuid(9);
    seedStanding(user, "terminated", 5);
    BatchId batch = BatchId.of("existing-terminated");

    runner.run(batch, SyntheticIdentityEnumeration.builder().add(user, "active").build(), 10);

    assertThat(standingOf(user)).contains("terminated");
    assertThat(transitionsFor(user)).isZero();
  }

  @Test // 16
  void aProviderPageLargerThanRequestedFailsClosedWithNoTruncationOrMutation() {
    BatchId batch = BatchId.of("oversized-page");
    assertThatThrownBy(
            () -> runner.run(batch, SyntheticIdentityEnumeration.eligible(10).oversizedFirstPage(1), 1))
        .isInstanceOfSatisfying(
            EnumerationValidationException.class,
            e -> assertThat(e.kind()).isEqualTo(EnumerationValidationException.Kind.PAGE_OVERSIZED));
    assertNoAccountEffect(batch);
  }

  @Test // 17
  void pageSizeZeroFailsBeforeAnyProviderWorkOrMutation() {
    BatchId batch = BatchId.of("page-size-zero");
    assertThatThrownBy(() -> runner.run(batch, SyntheticIdentityEnumeration.eligible(3), 0))
        .isInstanceOf(EnumerationValidationException.class);
    assertNoAccountEffect(batch);
  }

  @Test // 18
  void negativePageSizeFailsBeforeAnyProviderWorkOrMutation() {
    BatchId batch = BatchId.of("page-size-negative");
    assertThatThrownBy(() -> runner.run(batch, SyntheticIdentityEnumeration.eligible(3), -2))
        .isInstanceOf(EnumerationValidationException.class);
    assertNoAccountEffect(batch);
  }

  @Test // 19
  void aNonProgressingCursorFailsClosedWithNoMutation() {
    BatchId batch = BatchId.of("cursor-stuck");
    assertThatThrownBy(
            () -> runner.run(batch, SyntheticIdentityEnumeration.eligible(8).nonProgressingCursorAtPage(2), 2))
        .isInstanceOfSatisfying(
            EnumerationValidationException.class,
            e -> assertThat(e.kind()).isEqualTo(EnumerationValidationException.Kind.CURSOR_NOT_PROGRESSING));
    assertNoAccountEffect(batch);
  }

  @Test // 20
  void aCursorCycleFailsClosedWithNoMutation() {
    BatchId batch = BatchId.of("cursor-cycle");
    assertThatThrownBy(
            () -> runner.run(batch, SyntheticIdentityEnumeration.eligible(12).cursorCycleAtPage(3), 2))
        .isInstanceOfSatisfying(
            EnumerationValidationException.class,
            e -> assertThat(e.kind()).isEqualTo(EnumerationValidationException.Kind.CURSOR_CYCLE));
    assertNoAccountEffect(batch);
  }

  @Test // 21
  void aMalformedSourceIdentityFailsClosedWithNoMutation() {
    BatchId batch = BatchId.of("malformed-identity");
    assertThatThrownBy(
            () ->
                runner.run(
                    batch,
                    SyntheticIdentityEnumeration.builder()
                        .add(SyntheticIdentityEnumeration.deterministicUuid(1), "active")
                        .addRaw("00000000-not-a-uuid", "active")
                        .build(),
                    10))
        .isInstanceOfSatisfying(
            EnumerationValidationException.class,
            e -> assertThat(e.kind()).isEqualTo(EnumerationValidationException.Kind.IDENTITY_MALFORMED));
    assertNoAccountEffect(batch);
  }

  @Test // 33 (spot check — the full W2-B suite runs in the same `verify`)
  void bootstrappedRowsAreConsistentWithTheAcceptedW2BReadPath() {
    BatchId batch = BatchId.of("w2b-consistency");
    List<UUID> users =
        List.of(
            SyntheticIdentityEnumeration.deterministicUuid(1),
            SyntheticIdentityEnumeration.deterministicUuid(2));
    runner.run(
        batch,
        SyntheticIdentityEnumeration.builder().add(users.get(0), "active").add(users.get(1), "active").build(),
        10);

    dev.kpssos.platform.account.PostgresAccountStandingRepository repository =
        new dev.kpssos.platform.account.PostgresAccountStandingRepository(backfill.dataSource());
    for (UUID user : users) {
      assertThatCode(
              () ->
                  assertThat(repository.findByUserId(user).orElseThrow().standing().wireValue()).isEqualTo("active"))
          .doesNotThrowAnyException();
      assertThat(repository.transitionsFor(user)).hasSize(1);
    }
  }
}
