package dev.kpssos.platform.learning.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.LegacyTags;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.DigestedTags;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.DigestedText;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.StudySession;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.TopicProgress;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-E — {@link CanonicalJson} / {@link CanonicalMirrorForm}: the JSON bytes equal ECMAScript {@code JSON.stringify}
 * (vectors computed with Node), digests are SHA-256 over UTF-8, and a tail row (digest only, raw {@code null}) hashes
 * exactly like the baseline row of the same legacy row (T19).
 */
class CanonicalMirrorFormTest {

  private static final UUID USER = UUID.fromString("11111111-1111-4111-8111-111111111111");
  private static final UUID ID = UUID.fromString("a0000000-0000-4000-8000-000000000001");

  @Test
  void strings_escape_exactly_as_json_stringify() {
    // JSON.stringify(["a\"b\\c\n\t\b\f\r\u0001\u001f", "Türkçe ğüşöçı", "\ud800x", "😀", null]) in Node 20
    List<String> value = new ArrayList<>(Arrays.asList("a\"b\\c\n\t\b\f\r\u0001\u001f", "Türkçe ğüşöçı", "\ud800x", "😀", null));
    assertThat(CanonicalJson.write(value))
        .isEqualTo("[\"a\\\"b\\\\c\\n\\t\\b\\f\\r\\u0001\\u001f\",\"Türkçe ğüşöçı\",\"\\ud800x\",\"😀\",null]");
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("z", 1);
    m.put("a", -32768);
    m.put("b", true);
    m.put("u", ID);
    assertThat(CanonicalJson.write(m)).isEqualTo("{\"z\":1,\"a\":-32768,\"b\":true,\"u\":\"a0000000-0000-4000-8000-000000000001\"}");
  }

  @Test
  void digests_are_sha256_over_utf8_with_the_byte_length() {
    DigestedText empty = CanonicalMirrorForm.text("");
    assertThat(empty.sha256()).isEqualTo("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    assertThat(empty.length()).isZero();
    DigestedText turkish = CanonicalMirrorForm.text("ğ");
    assertThat(turkish.length()).isEqualTo(2);
    assertThat(CanonicalMirrorForm.text(null)).isNull();
    // sha256('["a",null]') — the JCS array of a TEXT[] with a NULL element
    assertThat(CanonicalMirrorForm.tags(Arrays.asList("a", null)).sha256())
        .isEqualTo(CanonicalJson.sha256("[\"a\",null]"));
    assertThat(CanonicalMirrorForm.tags(Arrays.asList("a", null)).count()).isEqualTo(2);
  }

  @Test
  void a_multi_dimensional_tags_value_digests_losslessly_as_json_stringify_with_its_cardinality() {
    // W7-C's baseline golden validResponses[0].learners[0].wrongAnswers[1].tags; sha256(JSON.stringify(v)) in Node
    List<Object> golden = List.of(List.of("a", "b"), Arrays.asList("c", null));
    DigestedTags d = CanonicalMirrorForm.tags(golden);
    assertThat(CanonicalJson.write(d.raw())).isEqualTo("[[\"a\",\"b\"],[\"c\",null]]");
    assertThat(d.sha256()).isEqualTo("42e9b6566486613b53f9dba551eaa9aa343d17c397ef8de53ad8205275b9fea5");
    assertThat(d.count()).as("cardinality = leaf count, NULL included").isEqualTo(4);
    assertThat(d.raw()).isEqualTo(golden);
    assertThat(LegacyTags.dimensions(golden)).containsExactly(2, 2);
    // escaping inside nested elements: sha256('[["a\"b","c\\d"],["NULL",null]]') in Node
    DigestedTags escaped = CanonicalMirrorForm.tags(List.of(List.of("a\"b", "c\\d"), Arrays.asList("NULL", null)));
    assertThat(escaped.sha256()).isEqualTo("fe35f49f921dd1a84f6abafd4b0732b2f8b8a6964d1fd8fa1f2e72645a2444fc");
    // the empty TEXT[] and a 3-D value
    assertThat(CanonicalMirrorForm.tags(List.of()).count()).isZero();
    assertThat(CanonicalMirrorForm.tags(List.of(List.of(List.of("x")), List.of(List.of("y")))).count()).isEqualTo(2);
  }

  @Test
  void a_shape_no_text_array_can_have_is_refused_never_flattened() {
    for (List<?> bad :
        List.<List<?>>of(
            List.of(List.of("a", "b"), List.of("c")), // jagged
            Arrays.asList("a", List.of("b")), // scalar and sub-array mixed
            List.of(List.of()), // empty sub-array (to_jsonb never renders one)
            List.of(List.of(List.of(List.of(List.of(List.of(List.of("deep"))))))), // 7 dimensions
            List.of(1), // a number element
            List.of(List.of(true)))) {
      assertThatThrownBy(() -> LegacyTags.copyOf(bad)).as(String.valueOf(bad)).isInstanceOf(IllegalArgumentException.class);
      assertThatThrownBy(() -> CanonicalMirrorForm.tags(bad)).isInstanceOf(IllegalArgumentException.class);
      assertThatThrownBy(() -> new LearnerBaseline.WrongAnswerRow(ID, "s", "t", false, null, "orta", "m", "r", new ArrayList<Object>(bad), "acik", 0, null,
              "2026-03-01T10:15:30.123456Z", "2026-03-01T10:15:30.123456Z"))
          .isInstanceOf(IllegalArgumentException.class);
    }
    assertThat(LegacyTags.copyOf(List.of(List.of(List.of(List.of(List.of(List.of("six"))))))).toString()).contains("six");
  }

  @Test
  void the_port_row_deep_copies_nested_tags_unmodifiably() {
    List<Object> inner = new ArrayList<>(Arrays.asList("c", null));
    List<Object> outer = new ArrayList<>(List.of(new ArrayList<>(List.of("a", "b")), inner));
    LearnerBaseline.WrongAnswerRow row = new LearnerBaseline.WrongAnswerRow(ID, "s", "t", false, null, "orta", "m", "r", outer, "acik", 0,
        null, "2026-03-01T10:15:30.123456Z", "2026-03-01T10:15:30.123456Z");
    inner.set(0, "mutated");
    outer.add(List.of("e", "f"));
    assertThat(row.tags()).isEqualTo(List.of(List.of("a", "b"), Arrays.asList("c", null)));
    assertThatThrownBy(() -> ((List<?>) row.tags().get(1)).clear()).isInstanceOf(UnsupportedOperationException.class);
    assertThatThrownBy(() -> row.tags().clear()).isInstanceOf(UnsupportedOperationException.class);
  }

  @Test
  void a_tail_row_with_digests_only_hashes_like_the_baseline_row() {
    LearnerBaseline.StudySessionRow raw =
        new LearnerBaseline.StudySessionRow(ID, "UNREPRESENTABLE", "matematik", "turev", null, -5, 32767, 0, 0, null,
            "kaynak \u0000 metni", "2026-03-01T10:15:30.123456Z");
    StudySession baseline = CanonicalMirrorForm.studySession(USER, raw, 7, Instant.parse("2026-03-01T00:00:00Z"));
    DigestedText tailSource = new DigestedText(null, baseline.source().sha256(), baseline.source().length());
    String tailJson =
        CanonicalMirrorForm.studySessionJson(ID, USER, "UNREPRESENTABLE", "matematik", "turev", null, -5, 32767, 0, 0, null, tailSource,
            "2026-03-01T10:15:30.123456Z");
    assertThat(CanonicalJson.sha256(tailJson)).isEqualTo(baseline.meta().rowSha256());
    assertThat(CanonicalMirrorForm.sha256(baseline)).isEqualTo(baseline.meta().rowSha256());
    assertThat(CanonicalMirrorForm.json(baseline)).doesNotContain("kaynak");
  }

  @Test
  void topic_progress_canonical_form_excludes_the_calculated_at_value_and_keeps_its_presence() {
    LearnerBaseline.TopicProgressRow a = new LearnerBaseline.TopicProgressRow("turev", true, 60, "{\"a\": 1}", "2026-03-01T00:00:00.000000Z", "2026-01-01T00:00:00.000000Z");
    LearnerBaseline.TopicProgressRow b = new LearnerBaseline.TopicProgressRow("turev", true, 60, "{\"a\": 1}", "2026-04-01T00:00:00.000000Z", "2026-01-01T00:00:00.000000Z");
    LearnerBaseline.TopicProgressRow never = new LearnerBaseline.TopicProgressRow("turev", true, 60, "{\"a\": 1}", null, "2026-01-01T00:00:00.000000Z");
    Instant now = Instant.parse("2026-05-01T00:00:00Z");
    TopicProgress ta = CanonicalMirrorForm.topicProgress(USER, a, 1, now);
    assertThat(ta.meta().rowSha256()).isEqualTo(CanonicalMirrorForm.topicProgress(USER, b, 1, now).meta().rowSha256());
    assertThat(ta.meta().rowSha256()).isNotEqualTo(CanonicalMirrorForm.topicProgress(USER, never, 1, now).meta().rowSha256());
    assertThat(ta.masteryCalculatedAt()).isEqualTo("2026-03-01T00:00:00.000000Z");
    assertThat(CanonicalMirrorForm.json(ta))
        .isEqualTo("{\"userId\":\"11111111-1111-4111-8111-111111111111\",\"topicKey\":\"turev\",\"isCompleted\":true,\"masteryScore\":60,"
            + "\"masteryComponents\":{\"sha256\":\"" + CanonicalJson.sha256("{\"a\": 1}") + "\",\"length\":8},\"masteryCalculated\":true,"
            + "\"createdAt\":\"2026-01-01T00:00:00.000000Z\"}");
  }
}
