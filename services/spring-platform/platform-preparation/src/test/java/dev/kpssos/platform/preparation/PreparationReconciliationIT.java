package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.contracts.generated.PreparationOrigin;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — LOCAL reconciliation of the baseline migration (MIGRATION_ROADMAP §M13.4
 * "Validation") against real persisted state. (The individual mismatch checks are proven with fault
 * injection in {@code PreparationReconciliationServiceTest}, because the immutability triggers make
 * an inconsistent Preparation impossible to write to a real database.)
 */
class PreparationReconciliationIT {

  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;

  @Test
  void aMigratedPopulationReconcilesExactly() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      List<ConfirmedLearner> learners = SyntheticLearners.learners(12);
      s.migration.run(new SyntheticLearners.FixtureSource(learners), 5);

      PreparationReconciliationReport report = s.reconciliation.reconcile(new SyntheticLearners.FixtureSource(learners), 4);

      assertThat(report.mismatches()).isEmpty();
      assertThat(report.isExactMatch()).isTrue();
      assertThat(report.confirmedLearners()).isEqualTo(12);
      assertThat(report.migratedBaselineCount()).as("total migrated baselines == confirmed learners").isEqualTo(12);
      assertThat(report.learnersWithMultiplePreparations()).isZero();
    }
  }

  /**
   * THE distinction the roadmap insists on, proven in one place against a real database:
   * "exactly one migrated baseline" is VALID; "exactly one Preparation / active" is FORBIDDEN.
   * A learner who owns the baseline AND two more Preparations, and has switched to one of them,
   * still reconciles exactly.
   */
  @Test
  void exactlyOneMigratedBaselineAndManyPreparationsAreBothTrueAtOnce() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      List<ConfirmedLearner> learners = SyntheticLearners.learners(4);
      s.migration.run(new SyntheticLearners.FixtureSource(learners), 10);

      UUID busy = learners.get(2).userId();
      Preparation extraA = s.create(busy);
      Preparation extraB = s.create(busy);
      s.service.selectPreparation(busy, extraB.id());

      PreparationReconciliationReport report = s.reconciliation.reconcile(new SyntheticLearners.FixtureSource(learners), 10);

      assertThat(report.mismatches()).isEmpty();
      assertThat(report.isExactMatch()).isTrue();

      // fact 1: every learner has exactly ONE migrated baseline
      for (ConfirmedLearner l : learners) {
        assertThat(s.repo.findByUser(l.userId()).stream().filter(x -> x.origin() == PreparationOrigin.MigrationBaseline)).hasSize(1);
      }
      assertThat(report.migratedBaselineCount()).isEqualTo(4);
      // fact 2, simultaneously: that learner owns MORE than one Preparation in total
      assertThat(s.repo.findByUser(busy)).hasSize(3);
      assertThat(s.repo.findByUser(busy)).extracting(Preparation::id).contains(extraA.id(), extraB.id(), TARGET.baselinePreparationId(busy));
      assertThat(report.learnersWithMultiplePreparations()).isEqualTo(1);
      assertThat(report.learnersSelectedElsewhere()).as("they switched, which is valid").isEqualTo(1);
      // the compatibility adapter round-trips user -> selected preparation_id, and the map is unmoved
      assertThat(s.adapter.resolveSelectedPreparationId(busy)).isEqualTo(extraB.id());
      assertThat(s.adapter.migratedPreparationId(busy)).contains(TARGET.baselinePreparationId(busy));
    }
  }

  @Test
  void aLearnerTheMigrationNeverReachedIsReportedMissing() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      List<ConfirmedLearner> migrated = SyntheticLearners.learners(3);
      s.migration.run(new SyntheticLearners.FixtureSource(migrated), 10);

      List<ConfirmedLearner> larger = SyntheticLearners.learners(5); // two learners appeared that were never migrated
      PreparationReconciliationReport report = s.reconciliation.reconcile(new SyntheticLearners.FixtureSource(larger), 10);

      assertThat(report.isExactMatch()).isFalse();
      assertThat(report.mismatches()).filteredOn(m -> m.contains("no migration_baseline Preparation (missing)")).hasSize(2);
      assertThat(report.mismatches()).anyMatch(m -> m.contains("total migrated baseline count 3 != confirmed learner count 5"));
    }
  }

  /** A baseline that exists for someone the source does not confirm as a learner means something was fabricated. */
  @Test
  void aBaselineForANonLearnerIsCaughtByTheTotalCount() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      s.migration.run(new SyntheticLearners.FixtureSource(SyntheticLearners.learners(5)), 10);

      PreparationReconciliationReport report = s.reconciliation.reconcile(new SyntheticLearners.FixtureSource(SyntheticLearners.learners(3)), 10);

      assertThat(report.isExactMatch()).isFalse();
      assertThat(report.mismatches()).anyMatch(m -> m.contains("total migrated baseline count 5 != confirmed learner count 3"));
    }
  }

  @Test
  void reconciliationIsReadOnly() {
    try (PreparationProvisioning p = PreparationProvisioning.migrated();
        PreparationStack s = PreparationStack.of(p)) {
      List<ConfirmedLearner> learners = SyntheticLearners.learners(4);
      s.migration.run(new SyntheticLearners.FixtureSource(learners), 10);
      long prep = s.count("preparation");
      long map = s.count("legacy_user_preparation_map");
      long selected = s.count("selected_preparation");
      long outbox = s.count("platform_outbox");

      s.reconciliation.reconcile(new SyntheticLearners.FixtureSource(learners), 10);
      s.reconciliation.reconcile(new SyntheticLearners.FixtureSource(learners), 10);

      assertThat(List.of(s.count("preparation"), s.count("legacy_user_preparation_map"), s.count("selected_preparation"), s.count("platform_outbox")))
          .containsExactly(prep, map, selected, outbox);
    }
  }
}
