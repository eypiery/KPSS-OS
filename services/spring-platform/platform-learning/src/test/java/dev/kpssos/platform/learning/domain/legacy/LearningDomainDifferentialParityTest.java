package dev.kpssos.platform.learning.domain.legacy;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryModel.MasteryResult;
import dev.kpssos.platform.learning.domain.legacy.LegacySrLadder.SrTransition;
import dev.kpssos.platform.learning.domain.legacy.WrongAnswerResolution.Outcome;
import dev.kpssos.platform.learning.domain.legacy.WrongAnswerResolution.WrongAnswerState;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Function;
import org.junit.jupiter.api.Test;

/**
 * W7-D1 exit gate (WAVE7_EXECUTION_BRIEF §2 T10, §4 W7-D1) — TS → Java differential parity of the legacy formula ports.
 * Every case of {@code w7d1/learning-differential-corpus.json} carries what the authoritative progress-api TypeScript
 * returned ({@code services/spring-platform/scripts/generate-learning-differential-corpus.mjs}): {@code {ok: value}} or
 * {@code {throws: true}}. The Java ports must reproduce every one: zero mismatches, a closed {@code fn} list and a minimum
 * case count per {@code fn}. Values compare as JSON trees (numbers by value).
 *
 * <p>Regenerate (repo root): {@code npx tsx services/spring-platform/scripts/generate-learning-differential-corpus.mjs}.
 */
class LearningDomainDifferentialParityTest {

  private static final JsonNodeFactory F = JsonNodeFactory.instance;

  /** The closed function list and the minimum number of corpus cases each must have. */
  private static final Map<String, Integer> MIN_CASES_PER_FN = new LinkedHashMap<>();

  static {
    MIN_CASES_PER_FN.put("LegacySrLadder.transition", 5000);
    MIN_CASES_PER_FN.put("LegacySrLadder.addDaysToDate", 500);
    MIN_CASES_PER_FN.put("LegacySrLadder.levelScore", 50);
    MIN_CASES_PER_FN.put("LegacyMasteryModel.calculate", 500);
    MIN_CASES_PER_FN.put("LegacyMasteryRecompute.accuracyPct", 2000);
    MIN_CASES_PER_FN.put("WrongAnswerResolution.afterReview", 1000);
  }

  private static final Map<String, Function<JsonNode, JsonNode>> PORTS = new LinkedHashMap<>();

  static {
    PORTS.put(
        "LegacySrLadder.transition",
        a -> {
          SrTransition t =
              LegacySrLadder.transition(a.get("currentStep").asInt(), a.get("today").asText(), a.get("result").asText());
          ObjectNode o = F.objectNode();
          o.put("stepAfter", t.stepAfter());
          o.put("nextReviewDate", t.nextReviewDate());
          o.put("statusAfter", t.statusAfter());
          o.put("lapseCountDelta", t.lapseCountDelta());
          return o;
        });
    PORTS.put(
        "LegacySrLadder.addDaysToDate",
        a -> F.textNode(LegacySrLadder.addDaysToDate(a.get("date").asText(), a.get("days").asInt())));
    PORTS.put(
        "LegacySrLadder.levelScore",
        a -> F.numberNode(LegacySrLadder.levelScore(a.get("step").asInt(), a.get("status").asText())));
    PORTS.put(
        "LegacyMasteryModel.calculate",
        a -> {
          Double exam = a.get("examNormPerf").isNull() ? null : a.get("examNormPerf").asDouble();
          MasteryResult r =
              LegacyMasteryModel.calculate(a.get("last50AccuracyPct").asDouble(), a.get("srLevelScore").asDouble(), exam);
          ObjectNode o = F.objectNode();
          o.put("score", r.score());
          ObjectNode c = o.putObject("components");
          c.put("accuracy", r.components().accuracy());
          c.put("srLevel", r.components().srLevel());
          if (r.components().exam() == null) c.putNull("exam");
          else c.put("exam", r.components().exam().doubleValue());
          ObjectNode w = c.putObject("weights");
          w.put("ws", r.components().weights().ws());
          w.put("wr", r.components().weights().wr());
          w.put("wd", r.components().weights().wd());
          return o;
        });
    PORTS.put(
        "LegacyMasteryRecompute.accuracyPct",
        a -> F.numberNode(LegacyMasteryRecompute.accuracyPct(a.get("totalCorrect").asLong(), a.get("totalQuestions").asLong())));
    PORTS.put(
        "WrongAnswerResolution.afterReview",
        a -> {
          Outcome r =
              WrongAnswerResolution.afterReview(
                  a.get("refType").asText(),
                  a.get("linked").asBoolean(),
                  new WrongAnswerState(a.get("consecutiveCorrect").asInt(), a.get("status").asText()),
                  a.get("result").asText());
          ObjectNode o = F.objectNode();
          o.put("updated", r.updated());
          o.put("consecutiveCorrect", r.state().consecutiveCorrect());
          o.put("status", r.state().status());
          return o;
        });
  }

  @Test
  void the_java_ports_reproduce_every_corpus_case() {
    JsonNode corpus = W7d1RepoFiles.readClasspathJson("/w7d1/learning-differential-corpus.json");
    assertThat(corpus.get("count").asInt()).isEqualTo(corpus.get("cases").size());

    Map<String, Integer> counts = new TreeMap<>();
    List<String> mismatches = new ArrayList<>();
    for (JsonNode c : corpus.get("cases")) {
      String fn = c.get("fn").asText();
      Function<JsonNode, JsonNode> port = PORTS.get(fn);
      assertThat(port).as("closed fn list: unknown fn " + fn).isNotNull();
      counts.merge(fn, 1, Integer::sum);
      JsonNode expected = c.get("expected");
      JsonNode actual;
      try {
        actual = F.objectNode().set("ok", port.apply(c.get("args")));
      } catch (IllegalArgumentException | IllegalStateException e) {
        actual = F.objectNode().put("throws", true);
      }
      if (!sameJson(expected, actual)) {
        mismatches.add(fn + " " + c.get("args") + ": expected " + expected + ", got " + actual);
      }
    }
    assertThat(mismatches.size())
        .as("TS/Java mismatches; first: " + mismatches.subList(0, Math.min(20, mismatches.size())))
        .isZero();
    for (Map.Entry<String, Integer> e : MIN_CASES_PER_FN.entrySet()) {
      assertThat(counts.getOrDefault(e.getKey(), 0)).as("cases of " + e.getKey()).isGreaterThanOrEqualTo(e.getValue());
    }
    assertThat(counts.keySet()).containsExactlyInAnyOrderElementsOf(MIN_CASES_PER_FN.keySet());
  }

  @Test
  void the_corpus_covers_the_t22_and_range_edges() {
    JsonNode corpus = W7d1RepoFiles.readClasspathJson("/w7d1/learning-differential-corpus.json");
    boolean unrepresentableThrows = false;
    boolean unrepresentableKalici = false;
    boolean truncatedYear = false;
    boolean offLadder = false;
    for (JsonNode c : corpus.get("cases")) {
      if (!"LegacySrLadder.transition".equals(c.get("fn").asText())) continue;
      JsonNode a = c.get("args");
      JsonNode e = c.get("expected");
      if ("UNREPRESENTABLE".equals(a.get("today").asText())) {
        if (e.has("throws")) unrepresentableThrows = true;
        else if ("kalici".equals(e.get("ok").get("statusAfter").asText())) unrepresentableKalici = true;
      }
      if (e.has("ok") && e.get("ok").get("nextReviewDate").asText().startsWith("+010000")) truncatedYear = true;
      if (a.get("currentStep").asInt() == 2 && e.has("ok")) offLadder = true;
    }
    assertThat(unrepresentableThrows).as("UNREPRESENTABLE today throws when days are added").isTrue();
    assertThat(unrepresentableKalici).as("step 30 + hatirladim keeps the raw today, even UNREPRESENTABLE").isTrue();
    assertThat(truncatedYear).as("year 10000 is the truncated toISOString slice").isTrue();
    assertThat(offLadder).as("off-ladder steps are covered").isTrue();
  }

  private static boolean sameJson(JsonNode a, JsonNode b) {
    if (a.isNumber() && b.isNumber()) return a.asDouble() == b.asDouble();
    if (a.isObject() && b.isObject()) {
      if (a.size() != b.size()) return false;
      var it = a.fieldNames();
      while (it.hasNext()) {
        String k = it.next();
        if (!b.has(k) || !sameJson(a.get(k), b.get(k))) return false;
      }
      return true;
    }
    if (a.isArray() && b.isArray()) {
      if (a.size() != b.size()) return false;
      for (int i = 0; i < a.size(); i++) if (!sameJson(a.get(i), b.get(i))) return false;
      return true;
    }
    return a.equals(b);
  }
}
