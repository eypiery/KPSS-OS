package dev.kpssos.platform.curriculum;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.curriculum.LegacyCurriculumSource.LegacyCurriculumTree;
import dev.kpssos.platform.curriculum.LegacyCurriculumSource.LegacySubject;
import org.junit.jupiter.api.Test;

/**
 * Unit tests (no I/O beyond the bundled classpath resource, no DB) for the real {@code
 * src/main} legacy source — proves it reads the REAL current canonical curriculum content
 * (docs/master-program/KPSS_OS_topics_v1_0.json, bundled verbatim) faithfully.
 */
class CanonicalJsonCurriculumSourceTest {

  private final CanonicalJsonCurriculumSource source = new CanonicalJsonCurriculumSource(new ObjectMapper());

  @Test
  void loads_the_real_current_6_subjects_and_104_topics() {
    LegacyCurriculumTree tree = source.load();
    assertThat(tree.curriculumVersionMarker()).isEqualTo("1.0");
    assertThat(tree.subjects()).hasSize(6);

    int totalTopics = tree.subjects().stream().mapToInt(s -> s.topics().size()).sum();
    assertThat(totalTopics).isEqualTo(104); // KPSS_OS_topics_v1_0.json _meta.toplam_konu
  }

  @Test
  void every_subject_key_and_ordering_matches_the_real_canonical_source() {
    LegacyCurriculumTree tree = source.load();
    assertThat(tree.subjects()).extracting(LegacySubject::key)
        .containsExactly("turkce", "matematik", "tarih", "cografya", "vatandaslik", "guncel");
    assertThat(tree.subjects()).extracting(LegacySubject::sortOrder).containsExactly(1, 2, 3, 4, 5, 6);
  }

  @Test
  void turkce_carries_its_real_topic_content_in_order() {
    LegacyCurriculumTree tree = source.load();
    LegacySubject turkce = tree.subjects().stream().filter(s -> s.key().equals("turkce")).findFirst().orElseThrow();
    assertThat(turkce.topics()).isNotEmpty();
    assertThat(turkce.topics().get(0).key()).isEqualTo("sozcukte-anlam");
    assertThat(turkce.topics().get(0).name()).isEqualTo("Sözcükte Anlam");
  }

  @Test
  void legacy_ids_are_honestly_null_no_provider_connection_no_fabrication() {
    LegacyCurriculumTree tree = source.load();
    for (LegacySubject subject : tree.subjects()) {
      assertThat(subject.legacySubjectId()).isNull();
      subject.topics().forEach(topic -> assertThat(topic.legacyTopicId()).isNull());
    }
  }

  @Test
  void repeated_loads_are_identical_pure_deterministic_file_read() {
    LegacyCurriculumTree first = source.load();
    LegacyCurriculumTree second = source.load();
    assertThat(first).isEqualTo(second);
  }
}
