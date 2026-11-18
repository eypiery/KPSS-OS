package dev.kpssos.platform.curriculum.learningmap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.curriculum.CurriculumIdentity;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** W7-H — the canonical topicKey -> subjectKey index (WAVE7_EXECUTION_BRIEF §1 C12, §4 W7-H). */
class CanonicalTopicKeyIndexTest {

  @Test
  void the_bundled_curriculum_indexes_104_globally_unique_keys_over_six_subjects() {
    CanonicalTopicKeyIndex index = CanonicalTopicKeyIndex.fromBundledJson(LearningMapFixtures.JSON);
    assertThat(index.curriculumVersionMarker()).isEqualTo("1.0");
    assertThat(index.size()).isEqualTo(104);
    Map<String, Integer> perSubject = new java.util.TreeMap<>();
    for (String key : index.topicKeys()) perSubject.merge(index.subjectOf(key).orElseThrow(), 1, Integer::sum);
    assertThat(perSubject)
        .containsExactlyInAnyOrderEntriesOf(
            Map.of("turkce", 15, "matematik", 35, "tarih", 21, "cografya", 16, "vatandaslik", 11, "guncel", 6));
  }

  @Test
  void a_key_maps_to_the_deterministic_topic_id_of_its_subject() {
    CanonicalTopicKeyIndex index = CanonicalTopicKeyIndex.fromBundledJson(LearningMapFixtures.JSON);
    for (String key : index.topicKeys()) {
      String subject = index.subjectOf(key).orElseThrow();
      assertThat(index.topicId(key)).contains(CurriculumIdentity.topicId("1.0", subject, key));
    }
    assertThat(index.subjectOf("not-a-topic")).isEmpty();
    assertThat(index.topicId("not-a-topic")).isEmpty();
    assertThat(index.topicId(null)).isEmpty();
  }

  @Test
  void a_key_in_two_subjects_refuses_the_index() {
    Map<String, List<String>> tree = new LinkedHashMap<>();
    tree.put("turkce", List.of("paragraf", "ortak-konu"));
    tree.put("tarih", List.of("ortak-konu"));
    assertThatThrownBy(() -> CanonicalTopicKeyIndex.of("1.0", tree)).isInstanceOf(IllegalStateException.class).hasMessageContaining("ortak-konu");
  }

  @Test
  void a_key_twice_in_one_subject_a_blank_key_and_an_empty_tree_are_refused() {
    assertThatThrownBy(() -> CanonicalTopicKeyIndex.of("1.0", Map.of("turkce", List.of("a", "a")))).isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> CanonicalTopicKeyIndex.of("1.0", Map.of("turkce", List.of(" ")))).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> CanonicalTopicKeyIndex.of(" ", Map.of("turkce", List.of("a")))).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> CanonicalTopicKeyIndex.of("1.0", Map.of())).isInstanceOf(IllegalStateException.class);
  }
}
