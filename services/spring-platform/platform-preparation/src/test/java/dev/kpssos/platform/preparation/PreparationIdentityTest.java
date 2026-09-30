package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Pure unit tests for the deterministic migrated-baseline identity (no I/O). SYNTHETIC user ids only. */
class PreparationIdentityTest {

  /**
   * Golden literals, computed INDEPENDENTLY of this class (MD5 name-UUID over the documented
   * namespace string, in a separate implementation) and pinned as a drift detector: a migrated
   * baseline id must never silently change, or every later pin on it (Learning, M19/M20) dangles.
   */
  @Test
  void migrated_baseline_ids_are_pinned_to_golden_literals() {
    assertThat(PreparationIdentity.baselinePreparationId(SyntheticLearners.U1, "kpss", "v1"))
        .isEqualTo(UUID.fromString("f3e22580-cc80-3f1b-978f-34eede972689"));
    assertThat(PreparationIdentity.baselinePreparationId(SyntheticLearners.U2, "kpss", "v1"))
        .isEqualTo(UUID.fromString("a0a374c5-2253-3afc-805e-b83bfcd46daf"));
    assertThat(PreparationIdentity.baselinePreparationId(SyntheticLearners.HIGH_BIT, "kpss", "v1"))
        .isEqualTo(UUID.fromString("fc902482-7d9e-3883-9721-6dc1bdb52435"));
  }

  @Test
  void the_canonical_kpss_target_produces_the_golden_ids() {
    assertThat(BaselineTarget.KPSS_V1.baselinePreparationId(SyntheticLearners.U1))
        .isEqualTo(UUID.fromString("f3e22580-cc80-3f1b-978f-34eede972689"));
  }

  @Test
  void the_same_tuple_is_always_the_same_id() {
    UUID first = PreparationIdentity.baselinePreparationId(SyntheticLearners.U1, "kpss", "v1");
    for (int i = 0; i < 50; i++) {
      assertThat(PreparationIdentity.baselinePreparationId(SyntheticLearners.U1, "kpss", "v1")).isEqualTo(first);
    }
  }

  @Test
  void different_users_get_different_ids() {
    assertThat(PreparationIdentity.baselinePreparationId(SyntheticLearners.U1, "kpss", "v1"))
        .isNotEqualTo(PreparationIdentity.baselinePreparationId(SyntheticLearners.U2, "kpss", "v1"));
  }

  @Test
  void the_same_user_with_a_different_exam_or_curriculum_version_gets_a_different_id() {
    UUID base = PreparationIdentity.baselinePreparationId(SyntheticLearners.U1, "kpss", "v1");

    UUID otherExam = PreparationIdentity.baselinePreparationId(SyntheticLearners.U1, "yks", "v1");
    UUID otherCurriculum = PreparationIdentity.baselinePreparationId(SyntheticLearners.U1, "kpss", "v2");

    assertThat(otherExam).isNotEqualTo(base).isEqualTo(UUID.fromString("a1f1fb26-540d-373d-8fef-28f5d9d29a53"));
    assertThat(otherCurriculum).isNotEqualTo(base).isEqualTo(UUID.fromString("bdc4a1af-8efa-3fc3-888a-0b370926167c"));
  }

  @Test
  void ids_are_name_based_not_random() {
    UUID id = PreparationIdentity.baselinePreparationId(SyntheticLearners.U1, "kpss", "v1");
    assertThat(id.version()).isEqualTo(3); // UUID.nameUUIDFromBytes always sets version 3 (MD5 name-based)
  }

  /** Enumeration order is an input to nothing: any permutation of the learners yields the same id per learner. */
  @Test
  void the_order_learners_are_enumerated_in_cannot_change_any_id() {
    List<UUID> users = new ArrayList<>();
    for (int i = 1; i <= 25; i++) users.add(SyntheticLearners.user(i));

    Map<UUID, UUID> reference = new HashMap<>();
    for (UUID u : users) reference.put(u, BaselineTarget.KPSS_V1.baselinePreparationId(u));

    for (long seed = 0; seed < 5; seed++) {
      List<UUID> shuffled = new ArrayList<>(users);
      Collections.shuffle(shuffled, new java.util.Random(seed));
      for (UUID u : shuffled) {
        assertThat(BaselineTarget.KPSS_V1.baselinePreparationId(u)).isEqualTo(reference.get(u));
      }
    }
    assertThat(reference.values()).as("all ids distinct").doesNotHaveDuplicates();
  }

  @Test
  void invalid_inputs_are_rejected() {
    assertThatThrownBy(() -> PreparationIdentity.baselinePreparationId(null, "kpss", "v1")).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> PreparationIdentity.baselinePreparationId(SyntheticLearners.U1, " ", "v1")).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> PreparationIdentity.baselinePreparationId(SyntheticLearners.U1, "kpss", null)).isInstanceOf(IllegalArgumentException.class);
  }
}
