package dev.kpssos.platform.curriculum;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Pure unit tests for the deterministic-ID strategy (no I/O). */
class CurriculumIdentityTest {

  @Test
  void the_same_input_always_hashes_to_the_same_id() {
    UUID a = CurriculumIdentity.versionId("1.0");
    UUID b = CurriculumIdentity.versionId("1.0");
    assertThat(a).isEqualTo(b);

    UUID subjectA = CurriculumIdentity.subjectId("1.0", "turkce");
    UUID subjectB = CurriculumIdentity.subjectId("1.0", "turkce");
    assertThat(subjectA).isEqualTo(subjectB);

    UUID topicA = CurriculumIdentity.topicId("1.0", "turkce", "sozcukte-anlam");
    UUID topicB = CurriculumIdentity.topicId("1.0", "turkce", "sozcukte-anlam");
    assertThat(topicA).isEqualTo(topicB);
  }

  @Test
  void a_different_version_marker_produces_a_different_id() {
    assertThat(CurriculumIdentity.versionId("1.0")).isNotEqualTo(CurriculumIdentity.versionId("2.0"));
    assertThat(CurriculumIdentity.subjectId("1.0", "turkce")).isNotEqualTo(CurriculumIdentity.subjectId("2.0", "turkce"));
  }

  @Test
  void a_different_key_produces_a_different_id_even_under_the_same_version() {
    assertThat(CurriculumIdentity.subjectId("1.0", "turkce")).isNotEqualTo(CurriculumIdentity.subjectId("1.0", "matematik"));
    assertThat(CurriculumIdentity.topicId("1.0", "turkce", "sozcukte-anlam"))
        .isNotEqualTo(CurriculumIdentity.topicId("1.0", "turkce", "cumlede-anlam"));
  }

  @Test
  void a_topic_id_also_depends_on_its_subject_key_not_only_its_own_key() {
    // the same topic KEY under two different subjects must not collide
    UUID underTurkce = CurriculumIdentity.topicId("1.0", "turkce", "giris");
    UUID underMatematik = CurriculumIdentity.topicId("1.0", "matematik", "giris");
    assertThat(underTurkce).isNotEqualTo(underMatematik);
  }

  @Test
  void identity_ids_are_version_4_uuids_not_random() {
    // UUID.nameUUIDFromBytes always sets the version nibble to 3 (name-based, MD5) — proves this
    // is a deterministic name-UUID scheme, not java.util.UUID.randomUUID().
    UUID id = CurriculumIdentity.subjectId("1.0", "turkce");
    assertThat(id.version()).isEqualTo(3);
  }

  @Test
  void blank_inputs_are_rejected() {
    assertThrows(IllegalArgumentException.class, () -> CurriculumIdentity.versionId(""));
    assertThrows(IllegalArgumentException.class, () -> CurriculumIdentity.versionId(null));
    assertThrows(IllegalArgumentException.class, () -> CurriculumIdentity.subjectId("1.0", " "));
    assertThrows(IllegalArgumentException.class, () -> CurriculumIdentity.topicId("1.0", "turkce", ""));
  }
}
