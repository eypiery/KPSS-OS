package dev.kpssos.platform.preparation;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Pure unit tests for the baseline pins artifact and the fail-closed pin validator. */
class BaselineTargetAndPinsTest {

  @Test
  void the_kpss_baseline_target_carries_the_accepted_canonical_values() {
    BaselineTarget t = BaselineTarget.KPSS_V1;

    assertThat(t.examCode()).isEqualTo("kpss");
    assertThat(t.curriculumVersionLabel()).isEqualTo("v1");
    assertThat(t.migratedFrom()).isEqualTo("kpss-single-user-v1");
    // ID-only pins: the accepted W3-C ExamVersion and W3-B CurriculumVersion identities
    assertThat(t.examVersionId()).isEqualTo(UUID.fromString("c82f749e-1497-3b9b-b450-a541160f4f3f"));
    assertThat(t.curriculumVersionId()).isEqualTo(UUID.fromString("eca4be84-ec50-3637-b097-af5146bcec10"));
  }

  @Test
  void migrated_from_must_be_a_strict_lineage_id_because_it_is_the_event_correlation_id() {
    assertThatThrownBy(() -> new BaselineTarget("kpss", "v1", UUID.randomUUID(), UUID.randomUUID(), "has spaces"))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new BaselineTarget("kpss", "v1", UUID.randomUUID(), UUID.randomUUID(), "x".repeat(65)))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new BaselineTarget("kpss", "v1", UUID.randomUUID(), UUID.randomUUID(), null))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void the_baseline_validator_accepts_only_the_accepted_pair() {
    PinnedVersionValidator v = PinnedVersionValidator.forBaseline(BaselineTarget.KPSS_V1);

    assertThatCode(() -> v.requireKnown(BaselineTarget.KPSS_V1.examVersionId(), BaselineTarget.KPSS_V1.curriculumVersionId()))
        .doesNotThrowAnyException();
    assertThatThrownBy(() -> v.requireKnown(UUID.randomUUID(), BaselineTarget.KPSS_V1.curriculumVersionId()))
        .isInstanceOf(UnpinnableVersionException.class)
        .hasMessageContaining("ExamVersion");
    assertThatThrownBy(() -> v.requireKnown(BaselineTarget.KPSS_V1.examVersionId(), UUID.randomUUID()))
        .isInstanceOf(UnpinnableVersionException.class)
        .hasMessageContaining("CurriculumVersion");
  }

  @Test
  void a_configured_validator_is_fail_closed_by_default_and_open_only_to_its_allow_list() {
    UUID exam = UUID.randomUUID();
    UUID curriculum = UUID.randomUUID();
    PinnedVersionValidator v = PinnedVersionValidator.configured(Set.of(exam), Set.of(curriculum));

    assertThatCode(() -> v.requireKnown(exam, curriculum)).doesNotThrowAnyException();
    assertThatThrownBy(() -> v.requireKnown(curriculum, exam)).isInstanceOf(UnpinnableVersionException.class);
    assertThatThrownBy(() -> PinnedVersionValidator.configured(Set.of(), Set.of()).requireKnown(exam, curriculum))
        .isInstanceOf(UnpinnableVersionException.class);
  }
}
