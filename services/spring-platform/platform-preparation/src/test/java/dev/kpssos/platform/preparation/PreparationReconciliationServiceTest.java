package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import dev.kpssos.contracts.generated.PreparationOrigin;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Fault-injection unit tests for {@link PreparationReconciliationService}. The real database
 * cannot be driven into an inconsistent state (Preparation rows are immutable by trigger), so a
 * stubbed repository proves that EACH reconciliation check fires — and fires on its own.
 */
class PreparationReconciliationServiceTest {

  private static final Instant T0 = Instant.parse("2026-09-30T12:00:00Z");
  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;

  /** A stubbed persistence world, built up per test. */
  private static final class World {
    final Map<UUID, List<Preparation>> owned = new HashMap<>();
    final Map<UUID, UUID> map = new HashMap<>();
    final Map<UUID, Preparation> selected = new HashMap<>();
    Long baselineCountOverride;

    /** A fully correct baseline for the user: owned + mapped + selected. */
    Preparation healthy(UUID user) {
      Preparation baseline = baseline(user);
      owned.computeIfAbsent(user, u -> new ArrayList<>()).add(baseline);
      map.put(user, baseline.id());
      selected.put(user, baseline);
      return baseline;
    }

    PreparationRepository repository() {
      PreparationRepository repo = mock(PreparationRepository.class);
      when(repo.findByUser(any())).thenAnswer(inv -> owned.getOrDefault(inv.<UUID>getArgument(0), List.of()));
      when(repo.findMigratedPreparationId(any())).thenAnswer(inv -> Optional.ofNullable(map.get(inv.<UUID>getArgument(0))));
      when(repo.findSelectedPreparation(any())).thenAnswer(inv -> Optional.ofNullable(selected.get(inv.<UUID>getArgument(0))));
      when(repo.countBaselines(any()))
          .thenAnswer(
              inv ->
                  baselineCountOverride != null
                      ? baselineCountOverride
                      : owned.values().stream().flatMap(List::stream).filter(p -> p.origin() == PreparationOrigin.MigrationBaseline).count());
      return repo;
    }

    PreparationReconciliationReport reconcile(List<UUID> sourceUsers) {
      PreparationRepository repo = repository();
      PreparationCompatibilityAdapter adapter = new PreparationCompatibilityAdapter(repo);
      List<ConfirmedLearner> learners = sourceUsers.stream().map(SyntheticLearners::learner).toList();
      return new PreparationReconciliationService(repo, adapter, adapter, TARGET).reconcile(new SyntheticLearners.FixtureSource(learners), 3);
    }
  }

  private static Preparation baseline(UUID user) {
    return Preparation.migrationBaseline(
        TARGET.baselinePreparationId(user), user, TARGET.examVersionId(), TARGET.curriculumVersionId(), T0, TARGET.migratedFrom());
  }

  private static Preparation userCreated(UUID user) {
    return Preparation.userCreated(UUID.randomUUID(), user, TARGET.examVersionId(), TARGET.curriculumVersionId(), T0);
  }

  private static Preparation baselineWith(UUID id, UUID user, UUID exam, UUID curriculum, String from) {
    return Preparation.migrationBaseline(id, user, exam, curriculum, T0, from);
  }

  // ---- the happy path, and the "both facts at once" requirement --------------------------------

  @Test
  void a_correctly_migrated_population_reconciles_exactly() {
    World w = new World();
    List<UUID> users = new ArrayList<>();
    for (int i = 1; i <= 7; i++) {
      UUID u = SyntheticLearners.user(i);
      users.add(u);
      w.healthy(u);
    }

    PreparationReconciliationReport report = w.reconcile(users);

    assertThat(report.mismatches()).isEmpty();
    assertThat(report.isExactMatch()).isTrue();
    assertThat(report.confirmedLearners()).isEqualTo(7);
    assertThat(report.migratedBaselineCount()).isEqualTo(7);
  }

  /**
   * "Exactly one MIGRATED baseline" is VALID; "exactly one Preparation total" is FORBIDDEN. A
   * learner who owns a baseline AND a second Preparation, and has switched to the second, must
   * still reconcile exactly.
   */
  @Test
  void one_migrated_baseline_plus_another_preparation_is_valid_both_facts_at_once() {
    World w = new World();
    UUID user = SyntheticLearners.U1;
    w.healthy(user);
    Preparation second = userCreated(user);
    w.owned.get(user).add(second);
    w.selected.put(user, second); // the learner switched to their second Preparation

    PreparationReconciliationReport report = w.reconcile(List.of(user));

    assertThat(report.isExactMatch()).as(String.join("; ", report.mismatches())).isTrue();
    assertThat(report.migratedBaselineCount()).as("exactly one migrated baseline").isEqualTo(1);
    assertThat(report.learnersWithMultiplePreparations()).as("and the learner owns more than one Preparation").isEqualTo(1);
    assertThat(report.learnersSelectedElsewhere()).isEqualTo(1);
  }

  // ---- each individual check fires --------------------------------------------------------------

  @Test
  void a_missing_baseline_is_reported() {
    World w = new World();
    w.healthy(SyntheticLearners.U1);

    PreparationReconciliationReport report = w.reconcile(List.of(SyntheticLearners.U1, SyntheticLearners.U2));

    assertThat(report.isExactMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("no migration_baseline Preparation (missing)"));
    assertThat(report.mismatches()).anyMatch(m -> m.contains("total migrated baseline count 1 != confirmed learner count 2"));
  }

  @Test
  void a_second_baseline_for_the_same_learner_is_reported() {
    World w = new World();
    UUID user = SyntheticLearners.U1;
    w.healthy(user);
    w.owned.get(user).add(baselineWith(UUID.randomUUID(), user, TARGET.examVersionId(), UUID.randomUUID(), TARGET.migratedFrom()));

    PreparationReconciliationReport report = w.reconcile(List.of(user));

    assertThat(report.isExactMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("2 migration_baseline Preparations (expected exactly one)"));
  }

  @Test
  void a_non_deterministic_preparation_id_is_reported() {
    World w = new World();
    UUID user = SyntheticLearners.U1;
    Preparation wrongId = baselineWith(UUID.randomUUID(), user, TARGET.examVersionId(), TARGET.curriculumVersionId(), TARGET.migratedFrom());
    w.owned.put(user, new ArrayList<>(List.of(wrongId)));
    w.map.put(user, wrongId.id());
    w.selected.put(user, wrongId);

    assertThat(w.reconcile(List.of(user)).mismatches()).anyMatch(m -> m.contains("not the deterministic id"));
  }

  @Test
  void a_wrong_exam_version_pin_is_reported() {
    World w = new World();
    UUID user = SyntheticLearners.U1;
    Preparation bad = baselineWith(TARGET.baselinePreparationId(user), user, UUID.randomUUID(), TARGET.curriculumVersionId(), TARGET.migratedFrom());
    w.owned.put(user, new ArrayList<>(List.of(bad)));
    w.map.put(user, bad.id());
    w.selected.put(user, bad);

    assertThat(w.reconcile(List.of(user)).mismatches()).anyMatch(m -> m.contains("ExamVersion pin"));
  }

  @Test
  void a_wrong_curriculum_version_pin_is_reported() {
    World w = new World();
    UUID user = SyntheticLearners.U1;
    Preparation bad = baselineWith(TARGET.baselinePreparationId(user), user, TARGET.examVersionId(), UUID.randomUUID(), TARGET.migratedFrom());
    w.owned.put(user, new ArrayList<>(List.of(bad)));
    w.map.put(user, bad.id());
    w.selected.put(user, bad);

    assertThat(w.reconcile(List.of(user)).mismatches()).anyMatch(m -> m.contains("CurriculumVersion pin"));
  }

  @Test
  void a_wrong_migrated_from_is_reported() {
    World w = new World();
    UUID user = SyntheticLearners.U1;
    Preparation bad = baselineWith(TARGET.baselinePreparationId(user), user, TARGET.examVersionId(), TARGET.curriculumVersionId(), "some-other-source");
    w.owned.put(user, new ArrayList<>(List.of(bad)));
    w.map.put(user, bad.id());
    w.selected.put(user, bad);

    PreparationReconciliationReport report = w.reconcile(List.of(user));
    assertThat(report.isExactMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("migrated_from is not 'kpss-single-user-v1'"));
  }

  @Test
  void a_missing_or_misdirected_compatibility_map_is_reported() {
    World w = new World();
    UUID missing = SyntheticLearners.U1;
    UUID misdirected = SyntheticLearners.U2;
    w.healthy(missing);
    w.map.remove(missing);
    w.healthy(misdirected);
    w.map.put(misdirected, UUID.randomUUID());

    PreparationReconciliationReport report = w.reconcile(List.of(missing, misdirected));

    assertThat(report.mismatches()).filteredOn(m -> m.contains("legacy_user -> preparation_id map")).hasSize(2);
  }

  @Test
  void an_unresolvable_selected_pointer_is_reported() {
    World w = new World();
    UUID user = SyntheticLearners.U1;
    w.healthy(user);
    w.selected.remove(user);

    assertThat(w.reconcile(List.of(user)).mismatches()).anyMatch(m -> m.contains("selected pointer does not resolve"));
  }

  /** A pointer that resolves to someone else's Preparation is refused by the adapter, so it never counts as "resolves". */
  @Test
  void a_selected_pointer_targeting_another_users_preparation_is_reported() {
    World w = new World();
    UUID user = SyntheticLearners.U1;
    w.healthy(user);
    w.selected.put(user, baseline(SyntheticLearners.U2)); // owned by U2

    assertThat(w.reconcile(List.of(user)).mismatches()).anyMatch(m -> m.contains("selected pointer does not resolve"));
  }

  /** A baseline exists for someone who is NOT a confirmed learner — i.e. something was fabricated. */
  @Test
  void a_baseline_for_a_non_learner_is_caught_by_the_total_count() {
    World w = new World();
    w.healthy(SyntheticLearners.U1);
    w.healthy(SyntheticLearners.U2); // U2 is not in the source below

    PreparationReconciliationReport report = w.reconcile(List.of(SyntheticLearners.U1));

    assertThat(report.isExactMatch()).isFalse();
    assertThat(report.mismatches()).anyMatch(m -> m.contains("total migrated baseline count 2 != confirmed learner count 1"));
  }

  @Test
  void the_listed_mismatches_are_bounded_but_never_undercounted() {
    World w = new World();
    List<UUID> users = new ArrayList<>();
    for (int i = 1; i <= 130; i++) users.add(SyntheticLearners.user(i)); // nobody migrated

    PreparationReconciliationReport report = w.reconcile(users);

    assertThat(report.isExactMatch()).isFalse();
    assertThat(report.mismatches()).hasSize(100);
    assertThat(report.omittedMismatches()).isPositive();
    assertThat(report.mismatches().size() + report.omittedMismatches()).isEqualTo(130 + 1); // 130 missing + the total-count line
  }

  @Test
  void mismatch_messages_never_contain_a_full_user_id() {
    World w = new World();

    PreparationReconciliationReport report = w.reconcile(List.of(SyntheticLearners.U1));

    assertThat(report.mismatches()).isNotEmpty();
    assertThat(report.mismatches()).noneMatch(m -> m.contains(SyntheticLearners.U1.toString()));
    assertThat(report.mismatches()).anyMatch(m -> m.contains("11111111"));
  }

  @Test
  void a_learner_whose_only_preparation_is_user_created_has_no_baseline() {
    World w = new World();
    UUID user = SyntheticLearners.U1;
    w.owned.put(user, new ArrayList<>(List.of(userCreated(user))));

    assertThat(w.reconcile(List.of(user)).mismatches()).anyMatch(m -> m.contains("no migration_baseline Preparation (missing)"));
  }
}
