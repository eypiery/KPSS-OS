package dev.kpssos.platform.examcatalog;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.examcatalog.KpssExamSource.ExamSectionInput;
import dev.kpssos.platform.examcatalog.KpssExamSource.KpssExamBaseline;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Unit tests (no I/O beyond the bundled classpath resource, no DB) for the real {@code src/main}
 * KPSS exam source — proves it reads the REAL current canonical exam-specific subject content
 * faithfully (the exam-owned slice of the same {@code docs/master-program/KPSS_OS_topics_v1_0.json}
 * that platform-curriculum's {@code CanonicalJsonCurriculumSource} reads in full), and that it
 * fails closed on malformed input.
 */
class CanonicalKpssExamSourceTest {

  private final CanonicalKpssExamSource source = new CanonicalKpssExamSource(new ObjectMapper());

  @Test
  void loads_the_real_current_kpss_baseline_with_6_sections() {
    KpssExamBaseline baseline = source.load();
    assertThat(baseline.examCode()).isEqualTo("kpss");
    assertThat(baseline.examName()).isEqualTo("KPSS");
    assertThat(baseline.examVersionMarker()).isEqualTo("1.0");
    assertThat(baseline.sections()).hasSize(6);
  }

  @Test
  void relocates_the_exact_real_question_counts_category_and_order_off_the_legacy_subjects() {
    KpssExamBaseline baseline = source.load();
    assertThat(baseline.sections())
        .extracting(ExamSectionInput::subjectKey, ExamSectionInput::questionCount, ExamSectionInput::categoryGroup, ExamSectionInput::sortOrder)
        .containsExactly(
            org.assertj.core.groups.Tuple.tuple("turkce", 30, "gy", 1),
            org.assertj.core.groups.Tuple.tuple("matematik", 30, "gy", 2),
            org.assertj.core.groups.Tuple.tuple("tarih", 27, "gk", 3),
            org.assertj.core.groups.Tuple.tuple("cografya", 18, "gk", 4),
            org.assertj.core.groups.Tuple.tuple("vatandaslik", 9, "gk", 5),
            org.assertj.core.groups.Tuple.tuple("guncel", 6, "gk", 6));
  }

  @Test
  void the_total_question_count_matches_the_real_120_question_kpss_exam() {
    KpssExamBaseline baseline = source.load();
    int total = baseline.sections().stream().mapToInt(ExamSectionInput::questionCount).sum();
    assertThat(total).isEqualTo(120);
  }

  /**
   * Golden literals computed once via {@code UUID.nameUUIDFromBytes} and pinned here as a drift
   * detector: if this test ever fails, {@link CurriculumSubjectReference}'s formula has silently
   * diverged from platform-curriculum's {@code CurriculumIdentity.subjectId("1.0", key)} — the
   * two independent implementations of the same cross-context ID convention (MIGRATION_ROADMAP
   * §M13.2) must always agree.
   */
  @Test
  void curriculum_subject_id_references_match_the_pinned_cross_context_convention() {
    KpssExamBaseline baseline = source.load();
    java.util.Map<String, UUID> byKey = new java.util.LinkedHashMap<>();
    baseline.sections().forEach(s -> byKey.put(s.subjectKey(), s.curriculumSubjectId()));

    assertThat(byKey.get("turkce")).isEqualTo(UUID.fromString("d0f37cdc-7489-3801-903f-d9f9a049e83f"));
    assertThat(byKey.get("matematik")).isEqualTo(UUID.fromString("29839d4e-1576-3893-8e17-5bd00766f3f9"));
    assertThat(byKey.get("tarih")).isEqualTo(UUID.fromString("438e7fb2-f234-3679-baee-d3da8def868d"));
    assertThat(byKey.get("cografya")).isEqualTo(UUID.fromString("c6a67352-02db-38b7-831f-65fb8fd8a53d"));
    assertThat(byKey.get("vatandaslik")).isEqualTo(UUID.fromString("b16d3f3d-8d7f-3270-afd5-36b46d76a022"));
    assertThat(byKey.get("guncel")).isEqualTo(UUID.fromString("c1923fb7-ac2e-33a7-8c43-518a1f10df66"));
  }

  @Test
  void repeated_loads_are_identical_pure_deterministic_file_read() {
    assertThat(source.load()).isEqualTo(source.load());
  }

  /**
   * The bundled slice exists so this module never depends on another module's resources — but a
   * private copy can silently rot. Compare, field by field and in order, the exam-owned values
   * with the canonical checked-in source (semantic, so formatting / line endings never matter).
   */
  @Test
  void the_bundled_exam_slice_has_not_drifted_from_the_canonical_docs_source() throws IOException {
    ObjectMapper mapper = new ObjectMapper();
    JsonNode canonical = mapper.readTree(Files.readString(locateCanonicalSource(), StandardCharsets.UTF_8));
    JsonNode bundled = bundledRoot(mapper);

    assertThat(bundled.path("subjects")).as("same subject count").hasSize(canonical.path("subjects").size());
    for (int i = 0; i < canonical.path("subjects").size(); i++) {
      JsonNode want = canonical.path("subjects").get(i);
      JsonNode have = bundled.path("subjects").get(i);
      for (String field : new String[] {"key", "category", "exam_question_count", "sort_order"}) {
        assertThat(have.path(field)).as("subject #%d field %s", i, field).isEqualTo(want.path(field));
      }
    }
  }

  /**
   * Hard ownership rule (MIGRATION_ROADMAP §M13.1): Exam Catalog must not duplicate Curriculum
   * Registry's data. The bundled resource carries no topic hierarchy and no subject name/color.
   */
  @Test
  void the_bundled_resource_carries_no_topic_hierarchy_and_no_curriculum_owned_subject_fields() throws IOException {
    JsonNode bundled = bundledRoot(new ObjectMapper());

    assertThat(bundled.has("topics")).as("no topic hierarchy inside Exam Catalog").isFalse();
    for (JsonNode subject : bundled.path("subjects")) {
      assertThat(subject.fieldNames()).toIterable().containsExactlyInAnyOrder("key", "category", "exam_question_count", "sort_order");
    }
  }

  @Test
  void a_missing_or_non_integer_exam_field_fails_closed_instead_of_defaulting_to_zero() throws IOException {
    ObjectMapper mapper = new ObjectMapper();
    String missingOrder = "{\"subjects\":[{\"key\":\"turkce\",\"category\":\"gy\",\"exam_question_count\":30}]}";
    String missingCount = "{\"subjects\":[{\"key\":\"turkce\",\"category\":\"gy\",\"sort_order\":1}]}";
    String textCount = "{\"subjects\":[{\"key\":\"turkce\",\"category\":\"gy\",\"exam_question_count\":\"30\",\"sort_order\":1}]}";
    String missingCategory = "{\"subjects\":[{\"key\":\"turkce\",\"exam_question_count\":30,\"sort_order\":1}]}";
    String noSubjects = "{\"subjects\":[]}";

    for (String json : new String[] {missingOrder, missingCount, textCount, missingCategory, noSubjects}) {
      org.assertj.core.api.Assertions.assertThatThrownBy(() -> CanonicalKpssExamSource.parse(mapper.readTree(json)))
          .as("must fail closed: %s", json)
          .isInstanceOfAny(IllegalStateException.class, IllegalArgumentException.class);
    }
  }

  private static JsonNode bundledRoot(ObjectMapper mapper) throws IOException {
    try (InputStream in = CanonicalKpssExamSource.class.getResourceAsStream(CanonicalKpssExamSource.RESOURCE_PATH)) {
      assertThat(in).as("bundled resource present").isNotNull();
      return mapper.readTree(in);
    }
  }

  private static Path locateCanonicalSource() {
    Path start = Path.of("").toAbsolutePath();
    for (Path dir = start; dir != null; dir = dir.getParent()) {
      Path candidate = dir.resolve("docs/master-program/KPSS_OS_topics_v1_0.json");
      if (Files.isRegularFile(candidate)) {
        return candidate;
      }
    }
    throw new AssertionError("could not locate docs/master-program/KPSS_OS_topics_v1_0.json above " + start);
  }
}
