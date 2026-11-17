package dev.kpssos.platform.knowledgeengine.delivery;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.knowledgeengine.delivery.BlockDeliveryPolicy.Treatment;
import dev.kpssos.platform.knowledgeengine.delivery.BlockDeliveryPolicy.TypeRule;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.Deliverable;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.NotDeliverable;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.Reason;
import java.nio.file.Files;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * W6-K leak contract (WAVE6_EXECUTION_BRIEF §4 W6-K): a planted {@code correct_answer} / {@code answer_rationale} /
 * solution sentinel in EVERY ratified type never appears in a {@code deliveryBody}; planted forbidden keys on verbatim
 * types → NotDeliverable; a ratified {@code common_mistake} → NotDeliverable; a ratified {@code quiz} ({@code plane:
 * "meta_content"}) → Deliverable without {@code scoring_policy}; the forbidden key set is the TypeScript one, verbatim.
 */
class DeliveryLeakContractTest {

  private static final JsonNode GOLDEN = DeliveryProjectionTest.GOLDEN;

  /** An independent copy of the brief C16 ban (the QB {@code LearnerSafety} pattern) used as the oracle. */
  private static final Pattern ORACLE =
      Pattern.compile(
          "^(answer.*|correct.*|is_?correct|rubric.*|unreleased.*|rationale_?unreleased|answer_?rationale|solution.*|grading.*"
              + "|explanation.*|why_?wrong|distractors?|misconception.*|scoring.*)$",
          Pattern.CASE_INSENSITIVE);

  private static ObjectNode typeFixture(String type) {
    return (ObjectNode) DeliveryProjectionTest.vector("type-" + type).get("input").get("body").deepCopy();
  }

  private static String canary(String what, String type) {
    return "KE-LEAK-CANARY-" + what + "-" + type;
  }

  private static void assertNoCanary(DeliveryOutcome out, String type, List<String> canaries) {
    if (out instanceof Deliverable d) {
      String text = d.deliveryBody().canonicalJson();
      for (String c : canaries) assertThat(text).as(type + " leaks " + c).doesNotContain(c);
      assertThat(text).as(type).doesNotContain(DeliveryScan.SENTINEL_MARKER);
    } else {
      String detail = ((NotDeliverable) out).detail();
      for (String c : canaries) assertThat(detail).as(type + " detail echoes a value").doesNotContain(c);
    }
  }

  @Test
  void theForbiddenKeySourceIsTheTypeScriptSourceVerbatim() throws Exception {
    String ts = Files.readString(DeliveryProjectionTest.repoRoot().resolve("packages/contracts/src/question-delivery.ts"));
    Matcher m = Pattern.compile("QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY =\\s*/(.+)/i;").matcher(ts);
    assertThat(m.find()).isTrue();
    assertThat(DeliveryScan.FORBIDDEN_LEARNER_KEY_SOURCE).isEqualTo(m.group(1)).isEqualTo(ORACLE.pattern());
    assertThat(DeliveryScan.FORBIDDEN_LEARNER_KEY.flags()).isEqualTo(Pattern.CASE_INSENSITIVE);
    // ONE single-line string literal in DeliveryScan.java (the TS test extracts it by text)
    String java =
        Files.readString(
            DeliveryProjectionTest.repoRoot()
                .resolve("services/spring-platform/platform-knowledge-engine/src/main/java/dev/kpssos/platform/knowledgeengine/delivery/DeliveryScan.java"));
    Matcher lit = Pattern.compile("FORBIDDEN_LEARNER_KEY_SOURCE\\s*=\\s*\"((?:[^\"\\\\]|\\\\.)*)\";").matcher(java);
    assertThat(lit.find()).isTrue();
    assertThat(lit.group(1)).isEqualTo(DeliveryScan.FORBIDDEN_LEARNER_KEY_SOURCE);
  }

  @Test
  void plantedAnswerMaterialInEveryRatifiedTypeNeverReachesADeliveryBody() {
    int deliverable = 0;
    for (TypeRule r : BlockDeliveryPolicy.RATIFIED_TYPES) {
      ObjectNode block = typeFixture(r.type());
      ObjectNode body = (ObjectNode) block.get("body");
      List<String> canaries = List.of(canary("CORRECT-ANSWER", r.type()), canary("ANSWER-RATIONALE", r.type()), canary("SOLUTION", r.type()));
      body.put("correct_answer", canaries.get(0));
      body.put("answer_rationale", canaries.get(1));
      body.put("solution_ref", canaries.get(2));
      DeliveryOutcome out = DeliveryProjection.project(block);
      assertNoCanary(out, r.type(), canaries);
      switch (r.treatment()) {
        case VERBATIM -> assertThat(((NotDeliverable) out).reason()).as(r.type()).isEqualTo(Reason.FORBIDDEN_KEY);
        case ASSESSMENT_PROJECTION, QUIZ_ALLOW_LIST -> {
          assertThat(out.isDeliverable()).as(r.type()).isTrue();
          deliverable++;
        }
        case HELD -> assertThat(out.isDeliverable()).as(r.type()).isFalse();
      }
    }
    assertThat(deliverable).isEqualTo(2);
  }

  @Test
  void aPlantedSentinelUnderABenignKeyIsStrippedOrHeldInEveryType() {
    for (TypeRule r : BlockDeliveryPolicy.RATIFIED_TYPES) {
      ObjectNode block = typeFixture(r.type());
      String c = canary("BENIGN-NOTE", r.type());
      ((ObjectNode) block.get("body")).put("note", c);
      DeliveryOutcome out = DeliveryProjection.project(block);
      assertNoCanary(out, r.type(), List.of(c));
      if (r.treatment() == Treatment.VERBATIM) assertThat(((NotDeliverable) out).reason()).as(r.type()).isEqualTo(Reason.SENTINEL_VALUE);
    }
  }

  @Test
  void aForbiddenKeyAtAnyDepthOfAVerbatimBodyIsNotDeliverable() {
    for (TypeRule r : BlockDeliveryPolicy.RATIFIED_TYPES) {
      if (r.treatment() != Treatment.VERBATIM) continue;
      for (String key : List.of("isCorrect", "Distractors", "misconception_link", "gradingNote", "unreleasedRationale", "rubric", "why_wrong")) {
        ObjectNode block = typeFixture(r.type());
        ObjectNode body = (ObjectNode) block.get("body");
        ArrayNode deep = body.putArray("deep");
        deep.addObject().putObject("inner").put(key, "x");
        DeliveryOutcome out = DeliveryProjection.project(block);
        assertThat(out).as(r.type() + "/" + key).isInstanceOf(NotDeliverable.class);
        assertThat(((NotDeliverable) out).reason()).as(r.type() + "/" + key).isEqualTo(Reason.FORBIDDEN_KEY);
        assertThat(((NotDeliverable) out).detail()).isEqualTo("$.body.deep[0].inner." + key);
      }
    }
  }

  @Test
  void aRatifiedCommonMistakeIsNotDeliverableAndARatifiedQuizIsDeliverableWithoutScoringPolicy() {
    DeliveryOutcome mistake = DeliveryProjection.project(typeFixture("common_mistake"));
    assertThat(mistake).isEqualTo(new NotDeliverable(Reason.BLOCK_TYPE_HELD, "common_mistake"));
    DeliveryOutcome worked = DeliveryProjection.project(typeFixture("worked_example"));
    assertThat(worked).isEqualTo(new NotDeliverable(Reason.BLOCK_TYPE_HELD, "worked_example"));
    DeliveryOutcome template = DeliveryProjection.project(typeFixture("question_type"));
    assertThat(template).isEqualTo(new NotDeliverable(Reason.META_CONTENT_NOT_DELIVERABLE, "question_type"));

    ObjectNode quiz = typeFixture("quiz");
    assertThat(quiz.get("plane").asText()).isEqualTo("meta_content");
    assertThat(quiz.get("body").has("scoring_policy")).isTrue();
    String scoring = quiz.get("body").get("scoring_policy").asText();
    Deliverable d = (Deliverable) DeliveryProjection.project(quiz);
    String text = d.deliveryBody().canonicalJson();
    assertThat(text).doesNotContain("scoring_policy").doesNotContain(scoring);
  }

  @Test
  void everyGoldenSentinelIsAbsentFromEveryDeliveryBodyAndEveryDeliverableBodyIsKeyClean() {
    int sentinels = 0;
    int deliverable = 0;
    for (JsonNode vec : GOLDEN.get("vectors")) {
      String name = vec.get("name").asText();
      String input = vec.get("input").toString();
      DeliveryOutcome out = DeliveryProjectionTest.run(vec);
      for (JsonNode s : vec.get("sentinels")) {
        sentinels++;
        assertThat(input).as(name + " input holds " + s.asText()).contains(s.asText());
      }
      if (out instanceof Deliverable d) {
        deliverable++;
        String text = d.deliveryBody().canonicalJson();
        for (JsonNode s : vec.get("sentinels")) assertThat(text).as(name + " leaks " + s.asText()).doesNotContain(s.asText());
        assertThat(text).as(name).doesNotContain(DeliveryScan.SENTINEL_MARKER);
        assertThat(oracleHits(d.deliveryBody().json())).as(name).isZero();
      }
    }
    assertThat(sentinels).isGreaterThanOrEqualTo(15);
    assertThat(deliverable).isGreaterThanOrEqualTo(25);
  }

  private static int oracleHits(JsonNode node) {
    int hits = 0;
    if (node.isObject()) {
      for (var e : node.properties()) {
        if (ORACLE.matcher(e.getKey()).matches()) hits++;
        hits += oracleHits(e.getValue());
      }
    } else if (node.isArray()) {
      for (JsonNode c : node) hits += oracleHits(c);
    }
    return hits;
  }
}
