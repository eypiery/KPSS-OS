package dev.kpssos.platform.planner.domain.digest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.planner.domain.W8dRepoFiles;
import dev.kpssos.platform.planner.port.TextDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;

/**
 * W8-D — {@link PlannerRowDigest} reproduces the shared W8-C golden {@code planner.row-digest.v1} exactly: the canonical
 * JSON byte for byte, its UTF-8 byte count and the {@code rowSha256} of every vector (non-ASCII, non-BMP, JSON escapes,
 * nulls, T22 tokens, SMALLINT extremes included), and every {@code topicKeyForms} case.
 */
class PlannerRowDigestGoldenTest {

  private static final JsonNode GOLDEN = W8dRepoFiles.readJson(W8dRepoFiles.ROW_DIGEST_GOLDEN);

  @Test
  void the_golden_row_state_field_lists_are_the_records_components() {
    assertThat(GOLDEN.path("contract").asText()).isEqualTo("planner.row-digest");
    assertThat(GOLDEN.path("contractVersion").asInt()).isEqualTo(1);
    assertThat(texts(GOLDEN.path("rules").path("programDayRowState"))).containsExactly(
        componentNames(ProgramDayRowState.class).toArray(String[]::new));
    assertThat(texts(GOLDEN.path("rules").path("taskRowState"))).containsExactly(
        componentNames(TaskRowState.class).toArray(String[]::new));
  }

  @Test
  void every_vector_canonical_json_and_digest_exact() {
    int days = 0;
    int tasks = 0;
    for (JsonNode v : GOLDEN.get("vectors")) {
      String name = v.path("name").asText();
      JsonNode rs = v.get("rowState");
      String canonical;
      String digest;
      if ("programDay".equals(v.path("kind").asText())) {
        assertExactKeys(rs, componentNames(ProgramDayRowState.class), name);
        ProgramDayRowState s = dayState(rs);
        canonical = PlannerRowDigest.programDayCanonicalJson(s);
        digest = s.rowSha256();
        days++;
      } else {
        assertThat(v.path("kind").asText()).as(name).isEqualTo("task");
        assertExactKeys(rs, componentNames(TaskRowState.class), name);
        TaskRowState s = taskState(rs);
        canonical = PlannerRowDigest.taskCanonicalJson(s);
        digest = s.rowSha256();
        tasks++;
      }
      assertThat(canonical).as(name + " canonicalJson").isEqualTo(v.path("canonicalJson").asText());
      assertThat(PlannerRowDigest.utf8(canonical).length).as(name + " bytes").isEqualTo(v.path("canonicalJsonUtf8Bytes").asInt());
      assertThat(digest).as(name + " rowSha256").isEqualTo(v.path("rowSha256").asText());
      // The generic tree path agrees with the typed path.
      assertThat(PlannerRowDigest.canonicalJson(W8dRepoFiles.MAPPER.convertValue(rs, java.util.Map.class)))
          .as(name + " generic").isEqualTo(canonical);
    }
    assertThat(days).isEqualTo(5);
    assertThat(tasks).isEqualTo(7);
  }

  @Test
  void every_topic_key_form_exact() {
    int n = 0;
    for (JsonNode f : GOLDEN.get("topicKeyForms")) {
      String raw = f.get("raw").isNull() ? null : f.get("raw").textValue();
      TopicKeyForm form = TopicKeyForm.of(raw);
      assertThat(form.topicKey()).as(f.path("name").asText()).isEqualTo(f.get("topicKey").isNull() ? null : f.get("topicKey").textValue());
      assertThat(form.topicKeyOversize()).as(f.path("name").asText()).isEqualTo(digestOrNull(f.get("topicKeyOversize")));
      n++;
    }
    assertThat(n).isEqualTo(6);
  }

  @Test
  void text_digest_is_sha256_of_utf8_with_byte_length() {
    assertThat(PlannerRowDigest.textDigest("")).isEqualTo(
        new TextDigest("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", 0));
    assertThat(PlannerRowDigest.textDigest("ç").length()).isEqualTo(2);
    assertThat(PlannerRowDigest.textDigest("𝕏").length()).isEqualTo(4);
    // A lone surrogate encodes as U+FFFD (EF BF BD), like the TS reference encoder.
    assertThat(PlannerRowDigest.textDigest("\uD800")).isEqualTo(PlannerRowDigest.textDigest("�"));
    assertThat(PlannerRowDigest.textDigestOrNull(null)).isNull();
  }

  @Test
  void json_string_escaping_matches_ecmascript() {
    assertThat(PlannerRowDigest.canonicalJson("\"\\\b\t\n\f\r\u0000\u001f\u007f "))
        .isEqualTo("\"\\\"\\\\\\b\\t\\n\\f\\r\\u0000\\u001f\u007f \"");
    assertThat(PlannerRowDigest.canonicalJson("a\uD800b\uDC00")).isEqualTo("\"a\\ud800b\\udc00\"");
    assertThat(PlannerRowDigest.canonicalJson("𝕏")).isEqualTo("\"𝕏\"");
  }

  @Test
  void one_changed_field_changes_the_digest_bite() {
    JsonNode v = GOLDEN.get("vectors").get(5); // task-live
    TaskRowState s = taskState(v.get("rowState"));
    TaskRowState changed = new TaskRowState(s.userId(), s.taskId(), s.programDayId(), s.subjectKey(), s.topicKey(),
        s.topicKeyOversize(), s.type(), s.title(), s.targetQuestions(), "tamamlandi".equals(s.status()) ? "bekliyor" : "tamamlandi",
        s.carriedFromTaskId(), s.carryCount(), s.sortOrder(), s.completedAt(), s.cancelNote(), s.createdAt(), s.updatedAt());
    assertThat(changed.rowSha256()).isNotEqualTo(v.path("rowSha256").asText());
    assertThat(s.rowSha256()).isEqualTo(v.path("rowSha256").asText());
  }

  @Test
  void row_states_fail_closed_on_invalid_values() {
    TextDigest title = PlannerRowDigest.textDigest("t");
    assertThatThrownBy(() -> new ProgramDayRowState("u", "d", "2026-7-1", 1, "temel", false, false, false, null, null,
        null, null, "UNREPRESENTABLE", "UNREPRESENTABLE")).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new ProgramDayRowState("u", "d", "2026-07-01", 40000, "temel", false, false, false, null,
        null, null, null, "UNREPRESENTABLE", "UNREPRESENTABLE")).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new TaskRowState("u", "t", "d", null, "k", PlannerRowDigest.textDigest("k"), "tekrar", title, null,
        "bekliyor", null, 0, 1, null, null, "UNREPRESENTABLE", "UNREPRESENTABLE"))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new TaskRowState("u", "t", "d", null, "x".repeat(129), null, "tekrar", title, null,
        "bekliyor", null, 0, 1, null, null, "UNREPRESENTABLE", "UNREPRESENTABLE"))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new TaskRowState("u", "t", "d", null, null, null, "tekrar", title, null, "bekliyor", null,
        0, 1, "2026-07-15T06:00:00Z", null, "UNREPRESENTABLE", "UNREPRESENTABLE"))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new TextDigest("ABC", 0)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> PlannerRowDigest.canonicalJson(1.5d)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void task_set_sha256_is_order_independent_and_pinned() {
    List<String> hashes = new ArrayList<>();
    for (JsonNode v : GOLDEN.get("vectors")) {
      if ("task".equals(v.path("kind").asText())) {
        hashes.add(v.path("rowSha256").asText());
      }
    }
    String forward = PlannerRowDigest.taskSetSha256(hashes);
    List<String> reversed = new ArrayList<>(hashes);
    Collections.reverse(reversed);
    assertThat(PlannerRowDigest.taskSetSha256(reversed)).isEqualTo(forward);
    String sortedJson = PlannerRowDigest.canonicalJson(new ArrayList<>(new TreeSet<>(hashes)));
    assertThat(forward).isEqualTo(PlannerRowDigest.sha256Hex(PlannerRowDigest.utf8(sortedJson)));
    // The empty set is the digest of "[]".
    assertThat(PlannerRowDigest.taskSetSha256(List.of()))
        .isEqualTo("4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945");
    assertThat(PlannerRowDigest.taskSetSha256(hashes.subList(1, hashes.size()))).isNotEqualTo(forward);
    assertThatThrownBy(() -> PlannerRowDigest.taskSetSha256(List.of("not-hex"))).isInstanceOf(IllegalArgumentException.class);
  }

  // ---------------------------------------------------------------------------------------------------------------

  static ProgramDayRowState dayState(JsonNode rs) {
    return new ProgramDayRowState(
        rs.get("userId").textValue(),
        rs.get("programDayId").textValue(),
        rs.get("dayDate").textValue(),
        rs.get("dayNumber").intValue(),
        rs.get("phase").textValue(),
        rs.get("isBuffer").booleanValue(),
        rs.get("isExamDay").booleanValue(),
        rs.get("isRestDay").booleanValue(),
        digestOrNull(rs.get("note")),
        digestOrNull(rs.get("editNote")),
        textOrNull(rs.get("editedAt")),
        textOrNull(rs.get("closedAt")),
        rs.get("createdAt").textValue(),
        rs.get("updatedAt").textValue());
  }

  static TaskRowState taskState(JsonNode rs) {
    return new TaskRowState(
        rs.get("userId").textValue(),
        rs.get("taskId").textValue(),
        rs.get("programDayId").textValue(),
        textOrNull(rs.get("subjectKey")),
        textOrNull(rs.get("topicKey")),
        digestOrNull(rs.get("topicKeyOversize")),
        rs.get("type").textValue(),
        digestOrNull(rs.get("title")),
        rs.get("targetQuestions").isNull() ? null : rs.get("targetQuestions").intValue(),
        rs.get("status").textValue(),
        textOrNull(rs.get("carriedFromTaskId")),
        rs.get("carryCount").intValue(),
        rs.get("sortOrder").intValue(),
        textOrNull(rs.get("completedAt")),
        digestOrNull(rs.get("cancelNote")),
        rs.get("createdAt").textValue(),
        rs.get("updatedAt").textValue());
  }

  private static String textOrNull(JsonNode n) {
    return n.isNull() ? null : n.textValue();
  }

  private static TextDigest digestOrNull(JsonNode n) {
    if (n.isNull()) {
      return null;
    }
    assertExactKeys(n, List.of("sha256", "length"), "TextDigest");
    return new TextDigest(n.get("sha256").textValue(), n.get("length").intValue());
  }

  private static void assertExactKeys(JsonNode n, List<String> expected, String what) {
    TreeSet<String> actual = new TreeSet<>();
    for (Iterator<String> it = n.fieldNames(); it.hasNext(); ) {
      actual.add(it.next());
    }
    assertThat(actual).as(what + " keys").isEqualTo(new TreeSet<>(expected));
  }

  private static List<String> texts(JsonNode array) {
    List<String> out = new ArrayList<>();
    array.forEach(n -> out.add(n.textValue()));
    return out;
  }

  private static List<String> componentNames(Class<? extends Record> type) {
    List<String> out = new ArrayList<>();
    for (var c : type.getRecordComponents()) {
      out.add(c.getName());
    }
    return out;
  }
}
