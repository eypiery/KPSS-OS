package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.PreparationOrigin;
import java.lang.reflect.RecordComponent;
import java.time.Instant;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Pure unit tests for the Preparation domain model and the learner source vocabulary. */
class PreparationModelTest {

  private static final Instant T0 = Instant.parse("2026-09-30T12:00:00Z");
  private static final UUID EXAM = BaselineTarget.KPSS_V1.examVersionId();
  private static final UUID CURRICULUM = BaselineTarget.KPSS_V1.curriculumVersionId();

  @Test
  void a_baseline_requires_provenance_and_a_user_created_preparation_forbids_it() {
    assertThatThrownBy(
            () ->
                new Preparation(
                    UUID.randomUUID(), SyntheticLearners.U1, EXAM, CURRICULUM, PreparationOrigin.MigrationBaseline, T0, null))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(
            () ->
                new Preparation(
                    UUID.randomUUID(),
                    SyntheticLearners.U1,
                    EXAM,
                    CURRICULUM,
                    PreparationOrigin.UserCreated,
                    T0,
                    new Preparation.MigrationProvenance(T0, "kpss-single-user-v1")))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void the_baseline_factory_stamps_the_run_time_and_the_canonical_source_and_never_a_historical_date() {
    Preparation p = Preparation.migrationBaseline(UUID.randomUUID(), SyntheticLearners.U1, EXAM, CURRICULUM, T0, BaselineTarget.KPSS_SINGLE_USER_V1);

    assertThat(p.origin()).isEqualTo(PreparationOrigin.MigrationBaseline);
    assertThat(p.createdAt()).isEqualTo(T0);
    assertThat(p.migration().migratedAt()).isEqualTo(T0);
    assertThat(p.migration().migratedFrom()).isEqualTo("kpss-single-user-v1");
  }

  @Test
  void the_origin_wire_values_are_the_accepted_w3a_contract_values() {
    assertThat(PreparationOrigin.MigrationBaseline.wireValue()).isEqualTo("migration_baseline");
    assertThat(PreparationOrigin.UserCreated.wireValue()).isEqualTo("user_created");
  }

  /**
   * The public shape must not be able to imply "one Preparation per user": no selected / active /
   * current flag and no lifecycle status on the row. Selection is a separate Preparation-owned pointer.
   */
  @Test
  void a_preparation_carries_no_selected_active_current_or_status_component() {
    List<String> components = Arrays.stream(Preparation.class.getRecordComponents()).map(RecordComponent::getName).toList();

    assertThat(components)
        .containsExactly("id", "userId", "examVersionId", "curriculumVersionId", "origin", "createdAt", "migration");
    assertThat(components).noneMatch(n -> n.matches("(?i).*(selected|active|current|status|state|default).*"));
  }

  @Test
  void content_equality_ignores_timestamps_but_not_pins_owner_origin_or_source() {
    UUID id = UUID.randomUUID();
    Preparation a = Preparation.migrationBaseline(id, SyntheticLearners.U1, EXAM, CURRICULUM, T0, "kpss-single-user-v1");
    Preparation later = Preparation.migrationBaseline(id, SyntheticLearners.U1, EXAM, CURRICULUM, T0.plusSeconds(99), "kpss-single-user-v1");

    assertThat(a.sameContentAs(later)).as("a replay with a fresh clock is the same content").isTrue();
    assertThat(a.sameContentAs(Preparation.migrationBaseline(id, SyntheticLearners.U2, EXAM, CURRICULUM, T0, "kpss-single-user-v1"))).isFalse();
    assertThat(a.sameContentAs(Preparation.migrationBaseline(id, SyntheticLearners.U1, UUID.randomUUID(), CURRICULUM, T0, "kpss-single-user-v1"))).isFalse();
    assertThat(a.sameContentAs(Preparation.migrationBaseline(id, SyntheticLearners.U1, EXAM, UUID.randomUUID(), T0, "kpss-single-user-v1"))).isFalse();
    assertThat(a.sameContentAs(Preparation.migrationBaseline(id, SyntheticLearners.U1, EXAM, CURRICULUM, T0, "another-source"))).isFalse();
    assertThat(a.sameContentAs(Preparation.userCreated(id, SyntheticLearners.U1, EXAM, CURRICULUM, T0))).isFalse();
  }

  @Test
  void a_nil_or_missing_user_id_is_rejected() {
    assertThatThrownBy(() -> Preparation.userCreated(UUID.randomUUID(), null, EXAM, CURRICULUM, T0)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> Preparation.userCreated(UUID.randomUUID(), new UUID(0, 0), EXAM, CURRICULUM, T0))
        .isInstanceOf(IllegalArgumentException.class);
  }

  // ---- the "confirmed learner" definition ------------------------------------------------------

  @Test
  void an_auth_account_alone_is_not_a_confirmed_learner() {
    assertThatThrownBy(() -> new ConfirmedLearner(SyntheticLearners.U1, Set.of()))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("learner-state evidence");
    assertThatThrownBy(() -> new ConfirmedLearner(SyntheticLearners.U1, null)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new ConfirmedLearner(new UUID(0, 0), EnumSet.of(LegacyLearnerStateDataset.TASKS)))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void any_single_legacy_learner_state_dataset_is_enough_evidence() {
    for (LegacyLearnerStateDataset dataset : LegacyLearnerStateDataset.values()) {
      assertThat(new ConfirmedLearner(SyntheticLearners.U1, EnumSet.of(dataset)).stateEvidence()).containsExactly(dataset);
    }
  }

  /**
   * The evidence datasets must be exactly the KPSS learner-state tables of MIGRATION_ROADMAP §M6 —
   * and must NOT include account / profile / preference / derived rows.
   */
  @Test
  void the_evidence_datasets_are_exactly_the_m6_learner_state_tables() {
    assertThat(Arrays.stream(LegacyLearnerStateDataset.values()).map(Enum::name))
        .containsExactlyInAnyOrder(
            "USER_TOPIC_PROGRESS",
            "STUDY_SESSIONS",
            "WRONG_ANSWERS",
            "SR_ITEMS",
            "SR_REVIEWS",
            "PROGRAM_DAYS",
            "TASKS",
            "EXAMS",
            "EXAM_SUBJECT_RESULTS",
            "EXAM_TOPIC_RESULTS");
  }
}
