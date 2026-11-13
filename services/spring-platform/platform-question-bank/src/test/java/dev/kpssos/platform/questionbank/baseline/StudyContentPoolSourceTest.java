package dev.kpssos.platform.questionbank.baseline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;

/**
 * W5-N — the checked-in {@code @kpss/study-content} export and its strict file adapter: the real pool loads through the
 * pointer with the expected counts (487 = 116/157/105/109/0, 142 non-pool challenges, every id once), and any malformed
 * document fails closed.
 */
class StudyContentPoolSourceTest {

  private static final ObjectMapper JSON = new ObjectMapper();

  static StudyContentPool realPool() {
    return JsonStudyContentPoolSource.current().load();
  }

  @Test
  void theCurrentPoolLoadsWithTheExpectedCounts() {
    JsonStudyContentPoolSource source = JsonStudyContentPoolSource.current();
    StudyContentPool pool = source.load();
    assertThat(source.resourceName()).isEqualTo("baseline/study-content-pool." + pool.revision() + ".json");
    assertThat(pool.format()).isEqualTo(StudyContentPool.FORMAT);
    assertThat(pool.source()).isEqualTo("@kpss/study-content");
    assertThat(pool.items()).hasSize(487);
    assertThat(pool.subjectCounts())
        .containsExactlyInAnyOrderEntriesOf(
            Map.of(
                QuestionSubject.TURKCE, 116,
                QuestionSubject.MATEMATIK, 157,
                QuestionSubject.TARIH, 105,
                QuestionSubject.COGRAFYA, 109,
                QuestionSubject.VATANDASLIK, 0));
    assertThat(pool.nonPoolChallenges()).hasSize(142);
    assertThat(new HashSet<>(pool.allLegacyIds())).hasSize(487 + 142);
    for (StudyContentPool.Item item : pool.items()) {
      assertThat(item.legacyId()).matches("^[A-Z]{3}-\\d{2}-[a-z0-9-]+#\\d+$").startsWith(item.topicSlug() + "#");
      assertThat(item.distractors()).hasSizeBetween(3, 10);
    }
  }

  @Test
  void aNamedRevisionFileLoadsTheSamePool() {
    StudyContentPool current = realPool();
    StudyContentPool named = JsonStudyContentPoolSource.classpath("baseline/study-content-pool." + current.revision() + ".json").load();
    assertThat(named).isEqualTo(current);
    assertThatThrownBy(() -> JsonStudyContentPoolSource.classpath("baseline/study-content-pool.rev-missing.json").load())
        .isInstanceOf(StudyContentPoolFormatException.class);
  }

  @Test
  void itemsNeverPrintTheirContent() {
    StudyContentPool.Item item = realPool().items().get(0);
    assertThat(item.toString()).doesNotContain(item.correct()).doesNotContain(item.prompt()).contains(item.legacyId());
  }

  // --- strict reader ------------------------------------------------------------------------------

  private static ObjectNode minimalDocument() {
    ObjectNode root = JSON.createObjectNode();
    root.put("contentVersion", "1.0.0");
    root.put("format", StudyContentPool.FORMAT);
    root.put("revision", "rev-test");
    root.put("source", "@kpss/study-content");
    root.put("totalQuestions", 1);
    root.put("totalTopics", 1);
    ObjectNode subjects = root.putObject("subjects");
    for (QuestionSubject s : QuestionSubject.values()) subjects.put(s.wire(), s == QuestionSubject.TARIH ? 1 : 0);
    ArrayNode items = root.putArray("items");
    ObjectNode item = items.addObject();
    item.put("correct", "c");
    item.putArray("distractors").add("d1").add("d2").add("d3");
    item.putObject("explanation").put("kind", "kural").put("text", "e");
    item.put("legacyId", "TAR-01-x#1");
    item.put("prompt", "p?");
    item.put("shape", "metin");
    item.put("subject", "tarih");
    item.put("topicSlug", "TAR-01-x");
    ObjectNode challenge = root.putArray("nonPoolChallenges").addObject();
    challenge.put("legacyId", "TAR-01-x#2");
    challenge.put("reason", "r");
    challenge.put("subject", "tarih");
    challenge.put("topicSlug", "TAR-01-x");
    return root;
  }

  private static InputStream stream(String text) {
    return new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8));
  }

  private static StudyContentPool parse(ObjectNode doc) {
    return JsonStudyContentPoolSource.parse(stream(doc.toString()));
  }

  private static void rejects(Consumer<ObjectNode> mutation) {
    ObjectNode doc = minimalDocument();
    mutation.accept(doc);
    assertThatThrownBy(() -> parse(doc)).isInstanceOf(StudyContentPoolFormatException.class);
  }

  @Test
  void aWellFormedDocumentParses() {
    StudyContentPool pool = parse(minimalDocument());
    assertThat(pool.items()).hasSize(1);
    assertThat(pool.items().get(0).distractors()).containsExactly("d1", "d2", "d3");
    assertThat(pool.nonPoolChallenges()).hasSize(1);
  }

  @Test
  void everyMalformedDocumentFailsClosed() {
    rejects(d -> d.put("format", "other/v1"));
    rejects(d -> d.put("source", "elsewhere"));
    rejects(d -> d.put("revision", "../x"));
    rejects(d -> d.put("extra", true));
    rejects(d -> d.remove("nonPoolChallenges"));
    rejects(d -> d.put("totalQuestions", 2));
    rejects(d -> ((ObjectNode) d.get("subjects")).put("tarih", 0));
    rejects(d -> ((ObjectNode) d.get("subjects")).remove("vatandaslik"));
    rejects(d -> ((ObjectNode) d.get("subjects")).put("felsefe", 0));
    rejects(d -> ((ObjectNode) d.get("items").get(0)).put("sectionTitle", "leaks the answer"));
    rejects(d -> ((ObjectNode) d.get("items").get(0)).put("subject", "felsefe"));
    rejects(d -> ((ObjectNode) d.get("items").get(0)).put("correct", " "));
    rejects(d -> ((ObjectNode) d.get("items").get(0)).putArray("distractors").add("d1").add("d2"));
    rejects(d -> ((ObjectNode) d.get("items").get(0).get("explanation")).put("kind", "ipucu"));
    rejects(d -> ((ObjectNode) d.get("nonPoolChallenges").get(0)).put("legacyId", "TAR-01-x#1"));
    rejects(d -> ((ObjectNode) d.get("nonPoolChallenges").get(0)).put("reason", ""));
    assertThatThrownBy(() -> JsonStudyContentPoolSource.parse(stream("{\"format\":1,\"format\":2}")))
        .isInstanceOf(StudyContentPoolFormatException.class);
    assertThatThrownBy(() -> JsonStudyContentPoolSource.parse(stream("[]"))).isInstanceOf(StudyContentPoolFormatException.class);
    assertThatThrownBy(() -> JsonStudyContentPoolSource.parse(stream("{"))).isInstanceOf(StudyContentPoolFormatException.class);
  }

  @Test
  void aSyntheticPoolObeysTheSameInvariants() {
    StudyContentPool.Item a = item("SYN-01-a#1", "p", "c");
    assertThat(StudyContentPool.of("rev-a", List.of(a), List.of()).subjectCounts().get(QuestionSubject.TARIH)).isEqualTo(1);
    assertThatThrownBy(() -> StudyContentPool.of("rev-a", List.of(a, a), List.of())).isInstanceOf(StudyContentPoolFormatException.class);
    assertThatThrownBy(
            () ->
                StudyContentPool.of(
                    "rev-a", List.of(a), List.of(new StudyContentPool.NonPoolChallenge("SYN-01-a#1", QuestionSubject.TARIH, "SYN-01-a", "r"))))
        .isInstanceOf(StudyContentPoolFormatException.class);
  }

  static StudyContentPool.Item item(String legacyId, String prompt, String correct, String... distractors) {
    List<String> d = distractors.length == 0 ? List.of(correct + " d1", correct + " d2", correct + " d3") : List.of(distractors);
    return new StudyContentPool.Item(
        legacyId, QuestionSubject.TARIH, legacyId.substring(0, legacyId.indexOf('#')), prompt, correct, d, "metin", "kural", "synthetic explanation of " + legacyId);
  }
}
