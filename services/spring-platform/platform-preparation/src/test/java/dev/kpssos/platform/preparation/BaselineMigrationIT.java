package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.PreparationOrigin;
import dev.kpssos.platform.preparation.PreparationRepository.BaselineCheckpoint;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the deterministic, idempotent, restartable LOCAL baseline migration
 * (MIGRATION_ROADMAP §M13.4). SYNTHETIC learner ids only; no provider connection of any kind.
 */
class BaselineMigrationIT {

  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;
  private static final String RUN_KEY = TARGET.migratedFrom();

  private static PreparationRepository.BaselineCheckpoint checkpoint(PreparationStack s) {
    return s.repo.findCheckpoint(RUN_KEY).orElseThrow();
  }

  private static void rawInsertPreparation(PreparationStack s, UUID id, UUID user, UUID exam, UUID curriculum, boolean baseline) {
    s.ds
        .jdbc()
        .sql(
            "INSERT INTO preparation.preparation"
                + " (id, user_id, exam_version_id, curriculum_version_id, origin, created_at, migrated_at, migrated_from)"
                + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, ?, now(), "
                + (baseline ? "now(), 'kpss-single-user-v1'" : "NULL, NULL")
                + ")")
        .params(id.toString(), user.toString(), exam.toString(), curriculum.toString(), baseline ? "migration_baseline" : "user_created")
        .update();
  }

  private static void rawInsertMap(PreparationStack s, UUID user, UUID preparation) {
    s.ds
        .jdbc()
        .sql(
            "INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, migrated_from, migrated_at)"
                + " VALUES (?::uuid, ?::uuid, 'kpss-single-user-v1', now())")
        .params(user.toString(), preparation.toString())
        .update();
  }

  // ---- one deterministic, pinned baseline per confirmed learner --------------------------------------

  @Test
  void everyConfirmedLearnerGetsExactlyOneDeterministicPinnedBaselineWithFullProvenance() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      List<ConfirmedLearner> learners = SyntheticLearners.learners(7);

      BaselineMigrationResult result = s.migration.run(new SyntheticLearners.FixtureSource(learners), 3);

      assertThat(result.created()).isEqualTo(7);
      assertThat(result.alreadyMigrated()).isZero();
      assertThat(result.batches()).isEqualTo(3); // 3 + 3 + 1
      assertThat(result.completed()).isTrue();

      for (ConfirmedLearner learner : learners) {
        UUID user = learner.userId();
        List<Preparation> owned = s.repo.findByUser(user);
        assertThat(owned).as("exactly ONE Preparation created by the migration for each learner").hasSize(1);

        Preparation baseline = owned.get(0);
        assertThat(baseline.id()).isEqualTo(TARGET.baselinePreparationId(user)); // deterministic
        assertThat(baseline.userId()).isEqualTo(user);
        assertThat(baseline.origin()).isEqualTo(PreparationOrigin.MigrationBaseline);
        assertThat(baseline.examVersionId()).as("ExamVersion pin").isEqualTo(TARGET.examVersionId());
        assertThat(baseline.curriculumVersionId()).as("CurriculumVersion pin").isEqualTo(TARGET.curriculumVersionId());
        assertThat(baseline.migration().migratedFrom()).isEqualTo("kpss-single-user-v1");
        assertThat(baseline.migration().migratedAt()).as("migrated_at recorded").isEqualTo(PreparationStack.CLOCK.instant());
        assertThat(baseline.createdAt()).as("createdAt is the run time, never a fabricated date").isEqualTo(PreparationStack.CLOCK.instant());

        assertThat(s.repo.findMigratedPreparationId(user)).as("legacy_user -> preparation_id").contains(baseline.id());
        assertThat(s.adapter.resolveSelected(user)).as("selected pointer initially resolves to the baseline").isEqualTo(baseline);
      }

      // nothing beyond the seven baselines was written anywhere
      assertThat(s.count("preparation")).isEqualTo(7);
      assertThat(s.count("legacy_user_preparation_map")).isEqualTo(7);
      assertThat(s.count("selected_preparation")).isEqualTo(7);
      assertThat(s.count("platform_outbox")).as("one PreparationCreated per created baseline").isEqualTo(7);

      BaselineCheckpoint cp = checkpoint(s);
      assertThat(cp.completed()).isTrue();
      assertThat(cp.processedCount()).isEqualTo(7);
    }
  }

  @Test
  void theMigratedIdsAreTheGoldenLiteralsForTheSyntheticLearners() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      s.migration.run(
          new SyntheticLearners.FixtureSource(
              List.of(
                  SyntheticLearners.learner(SyntheticLearners.U1),
                  SyntheticLearners.learner(SyntheticLearners.U2),
                  SyntheticLearners.learner(SyntheticLearners.HIGH_BIT))),
          10);

      assertThat(s.repo.findMigratedPreparationId(SyntheticLearners.U1)).contains(UUID.fromString("f3e22580-cc80-3f1b-978f-34eede972689"));
      assertThat(s.repo.findMigratedPreparationId(SyntheticLearners.U2)).contains(UUID.fromString("a0a374c5-2253-3afc-805e-b83bfcd46daf"));
      assertThat(s.repo.findMigratedPreparationId(SyntheticLearners.HIGH_BIT)).contains(UUID.fromString("fc902482-7d9e-3883-9721-6dc1bdb52435"));
    }
  }

  /** An auth account with no learner-state can never be enumerated, so it can never get a Preparation. */
  @Test
  void anAccountThatWasNeverEnumeratedGetsNothing() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID accountWithNoLearnerState = SyntheticLearners.user(9999);

      s.migration.run(new SyntheticLearners.FixtureSource(SyntheticLearners.learners(3)), 10);

      assertThat(s.repo.findByUser(accountWithNoLearnerState)).isEmpty();
      assertThat(s.repo.findMigratedPreparationId(accountWithNoLearnerState)).isEmpty();
      assertThat(s.repo.findSelectedPreparationId(accountWithNoLearnerState)).isEmpty();
      assertThat(s.count("preparation")).isEqualTo(3);
    }
  }

  // ---- idempotency ----------------------------------------------------------------------------------------

  @Test
  void aRepeatRunIsAnIdempotentNoOpThatChangesNoRowAndEmitsNoEvent() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated()) {
      List<ConfirmedLearner> learners = SyntheticLearners.learners(7);
      List<Preparation> firstRows = new ArrayList<>();
      try (PreparationStack s = PreparationStack.of(p)) {
        s.migration.run(new SyntheticLearners.FixtureSource(learners), 3);
        for (ConfirmedLearner l : learners) firstRows.addAll(s.repo.findByUser(l.userId()));
      }

      // a LATER run, with a different clock, through brand-new instances
      Clock later = Clock.offset(PreparationStack.CLOCK, Duration.ofHours(1));
      try (PreparationStack s = PreparationStack.of(p, later)) {
        BaselineMigrationResult second = s.migration.run(new SyntheticLearners.FixtureSource(learners), 3);

        assertThat(second.created()).isZero();
        assertThat(second.alreadyMigrated()).isEqualTo(7);
        assertThat(second.pointersRepaired()).isZero();

        List<Preparation> secondRows = new ArrayList<>();
        for (ConfirmedLearner l : learners) secondRows.addAll(s.repo.findByUser(l.userId()));
        assertThat(secondRows).as("no row changed — not even a timestamp").isEqualTo(firstRows);
        assertThat(s.count("preparation")).isEqualTo(7);
        assertThat(s.count("legacy_user_preparation_map")).isEqualTo(7);
        assertThat(s.count("platform_outbox")).as("the replay emitted no second PreparationCreated").isEqualTo(7);
        assertThat(checkpoint(s).completed()).isTrue();
      }
    }
  }

  @Test
  void duplicateLearnersInTheSourceNeverCreateDuplicatePreparations() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      List<ConfirmedLearner> once = SyntheticLearners.learners(4);
      LegacyLearnerSource everyoneTwice =
          (after, limit) -> {
            List<ConfirmedLearner> page = new SyntheticLearners.FixtureSource(once).page(after, Math.max(1, limit / 2));
            List<ConfirmedLearner> doubled = new ArrayList<>();
            for (ConfirmedLearner l : page) {
              doubled.add(l);
              doubled.add(l);
            }
            return doubled;
          };

      BaselineMigrationResult result = s.migration.run(everyoneTwice, 4);

      assertThat(result.learnersProcessed()).isEqualTo(4);
      assertThat(result.created()).isEqualTo(4);
      assertThat(result.duplicatesSkipped()).isEqualTo(4);
      assertThat(s.count("preparation")).isEqualTo(4);
      for (ConfirmedLearner l : once) assertThat(s.repo.findByUser(l.userId())).hasSize(1);
    }
  }

  // ---- restart / checkpoint -----------------------------------------------------------------------------------

  @Test
  void aRealRestartThroughBrandNewInstancesResumesAfterTheCheckpointCursor() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated()) {
      List<ConfirmedLearner> learners = SyntheticLearners.learners(7);

      BaselineMigrationResult first;
      try (PreparationStack a = PreparationStack.of(p)) {
        first = a.migration.run(new SyntheticLearners.FixtureSource(learners), 2, 2); // stop after 2 batches
      }
      assertThat(first.completed()).isFalse();
      assertThat(first.created()).isEqualTo(4);

      // "process restart": every pool, repository and service above is gone; only PostgreSQL survives
      try (PreparationStack b = PreparationStack.of(p)) {
        BaselineCheckpoint cp = checkpoint(b);
        assertThat(cp.completed()).isFalse();
        assertThat(cp.processedCount()).isEqualTo(4);
        assertThat(cp.lastUserId()).isEqualTo(first.lastUserId());

        SyntheticLearners.FixtureSource source = new SyntheticLearners.FixtureSource(learners);
        BaselineMigrationResult second = b.migration.run(source, 2);

        assertThat(source.requestedCursors.get(0)).as("resumed AFTER the last committed learner, not from the start").isEqualTo(cp.lastUserId());
        assertThat(second.learnersProcessed()).isEqualTo(3);
        assertThat(second.created()).isEqualTo(3);
        assertThat(second.completed()).isTrue();

        assertThat(b.count("preparation")).isEqualTo(7);
        assertThat(b.count("platform_outbox")).as("each learner announced exactly once across both runs").isEqualTo(7);
        assertThat(checkpoint(b).completed()).isTrue();
        assertThat(checkpoint(b).processedCount()).isEqualTo(7);
      }
    }
  }

  @Test
  void aCrashMidRunLeavesTheCommittedBatchesAndResumesWithoutReprocessing() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated()) {
      List<ConfirmedLearner> learners = SyntheticLearners.learners(7);
      SyntheticLearners.FixtureSource crashing =
          new SyntheticLearners.FixtureSource(learners)
              .beforeEachPage(
                  call -> {
                    if (call == 3) throw new IllegalStateException("simulated crash while reading page 3");
                  });

      try (PreparationStack a = PreparationStack.of(p)) {
        assertThatThrownBy(() -> a.migration.run(crashing, 2)).isInstanceOf(IllegalStateException.class).hasMessageContaining("simulated crash");
        assertThat(a.count("preparation")).as("two committed batches survive the crash").isEqualTo(4);
      }

      try (PreparationStack b = PreparationStack.of(p)) {
        BaselineCheckpoint cp = checkpoint(b);
        assertThat(cp.completed()).isFalse();
        assertThat(cp.processedCount()).isEqualTo(4);

        SyntheticLearners.FixtureSource healthy = new SyntheticLearners.FixtureSource(learners);
        BaselineMigrationResult resumed = b.migration.run(healthy, 2);

        assertThat(healthy.requestedCursors.get(0)).isEqualTo(cp.lastUserId());
        assertThat(resumed.created()).isEqualTo(3);
        assertThat(resumed.alreadyMigrated()).as("nothing before the cursor was reprocessed").isZero();
        assertThat(b.count("preparation")).isEqualTo(7);
        assertThat(b.count("platform_outbox")).isEqualTo(7);
      }
    }
  }

  @Test
  void aFinishedRunThatIsRunAgainRescansFromTheStartAsNoOps() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      List<ConfirmedLearner> learners = SyntheticLearners.learners(5);
      s.migration.run(new SyntheticLearners.FixtureSource(learners), 2);

      SyntheticLearners.FixtureSource again = new SyntheticLearners.FixtureSource(learners);
      BaselineMigrationResult second = s.migration.run(again, 2);

      assertThat(again.requestedCursors.get(0)).as("a completed run starts over from the first learner").isNull();
      assertThat(second.alreadyMigrated()).isEqualTo(5);
      assertThat(second.created()).isZero();
      assertThat(checkpoint(s).processedCount()).isEqualTo(5);
    }
  }

  // ---- bounded batches --------------------------------------------------------------------------------------------

  @Test
  void theRunIsBoundedIntoTransactionsOfAtMostTheBatchSize() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      SyntheticLearners.FixtureSource source = new SyntheticLearners.FixtureSource(SyntheticLearners.learners(7));

      BaselineMigrationResult result = s.migration.run(source, 2);

      assertThat(result.batches()).isEqualTo(4); // 2 + 2 + 2 + 1
      assertThat(source.requestedCursors).as("4 data pages + the final empty page").hasSize(5);
      assertThat(s.count("preparation")).isEqualTo(7);
      assertThatThrownBy(() -> s.migration.run(source, 0)).isInstanceOf(IllegalArgumentException.class);
      assertThatThrownBy(() -> s.migration.run(source, BaselineMigrationService.MAX_BATCH_SIZE + 1)).isInstanceOf(IllegalArgumentException.class);
    }
  }

  @Test
  void aSourceThatReturnsMoreThanTheBatchLimitFailsClosedAndPersistsNothing() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      List<ConfirmedLearner> all = SyntheticLearners.learners(5);
      LegacyLearnerSource ignoresLimit = (after, limit) -> new SyntheticLearners.FixtureSource(all).page(after, 100);

      assertThatThrownBy(() -> s.migration.run(ignoresLimit, 2)).isInstanceOf(LegacyLearnerSourceContractException.class);

      assertThat(s.count("preparation")).isZero();
      assertThat(s.count("platform_outbox")).isZero();
    }
  }

  // ---- conflicts fail closed --------------------------------------------------------------------------------------

  /**
   * Seeds a conflicting state, runs the migration for five learners in ONE batch, and proves that
   * it fails closed AND rolls the whole batch back: not a single other learner's rows, not the
   * checkpoint advance, and not one event survive.
   */
  private void assertConflictFailsClosedAndRollsTheWholeBatchBack(Consumer<PreparationStack> seed) {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      seed.accept(s);
      long preparationsBefore = s.count("preparation");
      long mapBefore = s.count("legacy_user_preparation_map");

      assertThatThrownBy(() -> s.migration.run(new SyntheticLearners.FixtureSource(SyntheticLearners.learners(5)), 5))
          .isInstanceOf(BaselineConflictException.class);

      assertThat(s.count("preparation")).as("the batch rolled back — no other learner was migrated").isEqualTo(preparationsBefore);
      assertThat(s.count("legacy_user_preparation_map")).isEqualTo(mapBefore);
      assertThat(s.count("selected_preparation")).isZero();
      assertThat(s.count("platform_outbox")).as("no event survives a rolled-back batch").isZero();
      BaselineCheckpoint cp = checkpoint(s);
      assertThat(cp.completed()).isFalse();
      assertThat(cp.lastUserId()).as("the cursor did not advance").isNull();
      assertThat(cp.processedCount()).isZero();
    }
  }

  private static UUID conflictedUser() {
    return SyntheticLearners.user(3);
  }

  @Test
  void anExistingPreparationUnderTheDeterministicIdWithADifferentOriginFailsClosed() {
    assertConflictFailsClosedAndRollsTheWholeBatchBack(
        s -> rawInsertPreparation(s, TARGET.baselinePreparationId(conflictedUser()), conflictedUser(), PreparationStack.EXAM, PreparationStack.CURRICULUM, false));
  }

  @Test
  void anExistingBaselineUnderTheDeterministicIdWithADifferentPinFailsClosed() {
    assertConflictFailsClosedAndRollsTheWholeBatchBack(
        s -> rawInsertPreparation(s, TARGET.baselinePreparationId(conflictedUser()), conflictedUser(), UUID.randomUUID(), PreparationStack.CURRICULUM, true));
  }

  /**
   * The content check must stand on its own: with a VALID compatibility-map row present, the map
   * check cannot be what refuses this — only the pin mismatch can.
   */
  @Test
  void anExistingBaselineWithADifferentPinFailsClosedEvenWhenItsCompatibilityMapIsPresent() {
    assertConflictFailsClosedAndRollsTheWholeBatchBack(
        s -> {
          UUID id = TARGET.baselinePreparationId(conflictedUser());
          rawInsertPreparation(s, id, conflictedUser(), UUID.randomUUID(), PreparationStack.CURRICULUM, true);
          rawInsertMap(s, conflictedUser(), id);
        });
  }

  @Test
  void anExistingCorrectBaselineWithNoCompatibilityMapFailsClosed() {
    assertConflictFailsClosedAndRollsTheWholeBatchBack(
        s -> rawInsertPreparation(s, TARGET.baselinePreparationId(conflictedUser()), conflictedUser(), PreparationStack.EXAM, PreparationStack.CURRICULUM, true));
  }

  @Test
  void aDifferentBaselineForTheSameTupleUnderAnotherIdFailsClosed() {
    assertConflictFailsClosedAndRollsTheWholeBatchBack(
        s -> rawInsertPreparation(s, UUID.randomUUID(), conflictedUser(), PreparationStack.EXAM, PreparationStack.CURRICULUM, true));
  }

  @Test
  void aUserAlreadyMappedToADifferentMigratedPreparationFailsClosed() {
    assertConflictFailsClosedAndRollsTheWholeBatchBack(
        s -> {
          UUID other = UUID.randomUUID();
          rawInsertPreparation(s, other, conflictedUser(), UUID.randomUUID(), PreparationStack.CURRICULUM, true); // a different tuple
          rawInsertMap(s, conflictedUser(), other);
        });
  }

  // ---- the user's own state is never disturbed by the migration --------------------------------------------------

  @Test
  void aRepeatRunNeverMovesAPointerTheUserHasSinceSwitched() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      List<ConfirmedLearner> learners = SyntheticLearners.learners(3);
      s.migration.run(new SyntheticLearners.FixtureSource(learners), 10);

      UUID switcher = learners.get(0).userId();
      Preparation second = s.create(switcher);
      s.service.selectPreparation(switcher, second.id());

      BaselineMigrationResult again = s.migration.run(new SyntheticLearners.FixtureSource(learners), 10);

      assertThat(again.created()).isZero();
      assertThat(again.pointersRepaired()).as("an existing pointer is never touched").isZero();
      assertThat(s.adapter.resolveSelectedPreparationId(switcher)).as("still the user's own choice").isEqualTo(second.id());
      assertThat(s.repo.findByUser(switcher)).as("baseline AND the user-created one").hasSize(2);
      // and the mapping still points at the baseline, forever
      assertThat(s.repo.findMigratedPreparationId(switcher)).contains(TARGET.baselinePreparationId(switcher));
      for (int i = 1; i < 3; i++) {
        UUID other = learners.get(i).userId();
        assertThat(s.adapter.resolveSelectedPreparationId(other)).isEqualTo(TARGET.baselinePreparationId(other));
      }
    }
  }

  @Test
  void aLearnerWhoAlreadyOwnedAUserCreatedPreparationGainsABaselineAndKeepsTheirSelection() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      UUID user = SyntheticLearners.U1;
      Preparation theirs = s.create(user);
      s.service.selectPreparation(user, theirs.id());

      BaselineMigrationResult result = s.migration.run(new SyntheticLearners.FixtureSource(List.of(SyntheticLearners.learner(user))), 10);

      assertThat(result.created()).isEqualTo(1);
      assertThat(s.repo.findByUser(user)).extracting(Preparation::origin).containsExactlyInAnyOrder(PreparationOrigin.UserCreated, PreparationOrigin.MigrationBaseline);
      assertThat(s.adapter.resolveSelectedPreparationId(user)).as("their own selection is respected").isEqualTo(theirs.id());
      assertThat(s.repo.findMigratedPreparationId(user)).contains(TARGET.baselinePreparationId(user));
    }
  }

  @Test
  void aMissingPointerOnAnAlreadyMigratedLearnerIsRestoredNeverOverwritten() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      List<ConfirmedLearner> learners = SyntheticLearners.learners(3);
      s.migration.run(new SyntheticLearners.FixtureSource(learners), 10);
      UUID lost = learners.get(1).userId();
      // only the schema owner can remove a pointer (the runtime role has no DELETE)
      JdbcClient.create(p.ownerConnection()).sql("DELETE FROM preparation.selected_preparation WHERE user_id = ?::uuid").param(lost.toString()).update();

      BaselineMigrationResult again = s.migration.run(new SyntheticLearners.FixtureSource(learners), 10);

      assertThat(again.pointersRepaired()).isEqualTo(1);
      assertThat(again.created()).isZero();
      assertThat(s.adapter.resolveSelectedPreparationId(lost)).isEqualTo(TARGET.baselinePreparationId(lost));
    }
  }

  // ---- concurrent runners ---------------------------------------------------------------------------------------------

  /**
   * Two runners started at once on the SAME run key are an operator mistake, but the data must
   * still be safe: batches are serialised by an advisory lock, so nobody is ever migrated twice and
   * exactly one event per learner exists. The loser may be stopped by the shared checkpoint (it
   * fails closed with an IllegalStateException) — it must never produce a duplicate or a torn row.
   */
  @Test
  void twoConcurrentRunnersNeverDuplicateAnythingAndARerunCompletesCleanly() throws Exception {
    try (PreparationProvisioning p = PreparationProvisioning.migrated()) {
      List<ConfirmedLearner> learners = SyntheticLearners.learners(24);
      ExecutorService pool = Executors.newFixedThreadPool(2);
      try (PreparationStack a = PreparationStack.of(p);
          PreparationStack b = PreparationStack.of(p)) {
        List<Callable<Object>> jobs =
            List.of(
                () -> a.migration.run(new SyntheticLearners.FixtureSource(learners), 3),
                () -> b.migration.run(new SyntheticLearners.FixtureSource(learners), 3));
        for (Future<Object> f : pool.invokeAll(jobs)) {
          try {
            f.get();
          } catch (java.util.concurrent.ExecutionException e) {
            assertThat(e.getCause()).as("the only acceptable failure is the shared checkpoint stopping the loser").isInstanceOf(IllegalStateException.class);
          }
        }

        assertThat(a.count("preparation")).as("at most one baseline per learner").isLessThanOrEqualTo(24);
        assertThat(a.count("preparation")).isEqualTo(a.count("legacy_user_preparation_map"));
        assertThat(a.count("platform_outbox")).as("exactly one event per created baseline").isEqualTo(a.count("preparation"));

        // whatever the interleaving, one more run converges to the complete, exact state
        a.migration.run(new SyntheticLearners.FixtureSource(learners), 3);
        assertThat(a.count("preparation")).isEqualTo(24);
        assertThat(a.count("platform_outbox")).isEqualTo(24);
        assertThat(a.reconciliation.reconcile(new SyntheticLearners.FixtureSource(learners), 5).isExactMatch()).isTrue();
      } finally {
        pool.shutdownNow();
      }
    }
  }
}
