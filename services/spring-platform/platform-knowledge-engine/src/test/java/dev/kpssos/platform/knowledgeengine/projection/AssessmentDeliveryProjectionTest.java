package dev.kpssos.platform.knowledgeengine.projection;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * W5-M (d) — the KE assessment learner projection (decision D3), Spring half of the answer-key leak contract, on the SAME
 * golden vectors as the TypeScript {@code projectKeAssessmentForLearner}: every golden block projects to exactly its
 * golden projection; no sentinel held by stripped material (correct answer, answer rationale, solution refs, per-option
 * markers, distractor metadata, misconception edge targets) survives; no forbidden learner key appears; every rejected
 * block is refused; and the edge allow-list is the contract enum, without {@code misconception}.
 */
class AssessmentDeliveryProjectionTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final JsonNode GOLDEN = golden("question-delivery.ke-assessment-projection.v1.golden.json");

  /** The brief C16 learner key ban (the Question Bank's {@code LearnerSafety} pattern; the KE module may not depend on it). */
  private static final Pattern FORBIDDEN_LEARNER_KEY =
      Pattern.compile(
          "^(answer.*|correct.*|is_?correct|rubric.*|unreleased.*|rationale_?unreleased|answer_?rationale|solution.*|grading.*"
              + "|explanation.*|why_?wrong|distractors?|misconception.*|scoring.*)$",
          Pattern.CASE_INSENSITIVE);

  private static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      if (Files.isDirectory(dir.resolve("contracts/conformance"))) return dir;
      dir = dir.getParent();
    }
    throw new IllegalStateException("could not locate the repository root from " + Path.of("").toAbsolutePath());
  }

  private static JsonNode golden(String name) {
    try {
      return JSON.readTree(Files.readString(repoRoot().resolve("contracts/conformance").resolve(name)));
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
  }

  private static List<KeEdgeRow> edges(JsonNode node) {
    List<KeEdgeRow> rows = new ArrayList<>();
    for (JsonNode e : node) rows.add(new KeEdgeRow(e.get("fromId").asText(), e.get("toId").asText(), e.get("edgeType").asText()));
    return rows;
  }

  private static void forbiddenKeys(JsonNode node, String where, List<String> hits) {
    if (node.isObject()) {
      node.fields()
          .forEachRemaining(
              e -> {
                if (FORBIDDEN_LEARNER_KEY.matcher(e.getKey()).matches()) hits.add(where + "." + e.getKey());
                forbiddenKeys(e.getValue(), where + "." + e.getKey(), hits);
              });
    } else if (node.isArray()) {
      for (int i = 0; i < node.size(); i++) forbiddenKeys(node.get(i), where + "[" + i + "]", hits);
    }
  }

  @Test
  void everyGoldenBlockProjectsToExactlyItsGoldenProjectionWithoutLeaking() throws Exception {
    assertThat(GOLDEN.get("vectors").size()).isGreaterThanOrEqualTo(3);
    for (JsonNode vec : GOLDEN.get("vectors")) {
      String name = vec.get("name").asText();
      AssessmentDeliveryProjection.View view = AssessmentDeliveryProjection.project(vec.get("block"), edges(vec.get("edges")));
      JsonNode projected = JSON.valueToTree(view.toJson());
      assertThat(projected).as(name).isEqualTo(vec.get("projection"));
      List<String> order = new ArrayList<>();
      vec.get("projection").fieldNames().forEachRemaining(order::add);
      assertThat(new ArrayList<>(view.toJson().keySet())).as(name + " member order").isEqualTo(order);
      String text = JSON.writeValueAsString(projected);
      String input = JSON.writeValueAsString(vec.get("block")) + JSON.writeValueAsString(vec.get("edges"));
      for (JsonNode sentinel : vec.get("sentinels")) {
        assertThat(input).as(name + " input holds the sentinel").contains(sentinel.asText());
        assertThat(text).as(name + " leaks a sentinel").doesNotContain(sentinel.asText());
      }
      List<String> hits = new ArrayList<>();
      forbiddenKeys(projected, "$", hits);
      assertThat(hits).as(name).isEmpty();
      assertThat(view.edges()).noneMatch(e -> e.edgeType().equals("misconception"));
    }
  }

  @Test
  void theFullVectorReallyCarriesTheStrippedMaterial() {
    JsonNode full = GOLDEN.get("vectors").get(0);
    List<String> bodyKeys = new ArrayList<>();
    full.get("block").get("body").fieldNames().forEachRemaining(bodyKeys::add);
    assertThat(bodyKeys).contains("correct_answer", "answer_rationale", "solution_ref", "options", "distractors");
    assertThat(edges(full.get("edges"))).anyMatch(e -> e.edgeType().equals("misconception"));
  }

  @Test
  void everyRejectedBlockIsRefused() {
    assertThat(GOLDEN.get("rejected").size()).isGreaterThanOrEqualTo(10);
    for (JsonNode r : GOLDEN.get("rejected")) {
      assertThatThrownBy(() -> AssessmentDeliveryProjection.project(r.get("block"), edges(r.get("edges"))))
          .as(r.get("name").asText())
          .isInstanceOf(IllegalArgumentException.class);
    }
  }

  @Test
  void theEdgeAllowListIsTheContractEnumAndTheTypeScriptList() throws Exception {
    JsonNode schema = JSON.readTree(Files.readString(repoRoot().resolve("contracts/schema/shared/question-delivery.v1.json")));
    List<String> schemaEnum = new ArrayList<>();
    schema.get("$defs").get("KeAssessmentLearnerEdgeType").get("enum").forEach(e -> schemaEnum.add(e.asText()));
    assertThat(AssessmentDeliveryProjection.LEARNER_EDGE_TYPES).isEqualTo(schemaEnum).doesNotContain("misconception");
    String ts = Files.readString(repoRoot().resolve("packages/contracts/src/question-delivery.ts"));
    Matcher m = Pattern.compile("KE_ASSESSMENT_LEARNER_EDGE_TYPES = \\[([^\\]]*)\\]").matcher(ts);
    assertThat(m.find()).isTrue();
    assertThat(Arrays.stream(m.group(1).split(",")).map(s -> s.trim().replace("\"", "")).toList()).isEqualTo(schemaEnum);
  }

  @Test
  void theViewHasExactlyTheGeneratedContractMembers() {
    JsonNode vec = GOLDEN.get("vectors").get(0);
    AssessmentDeliveryProjection.View view = AssessmentDeliveryProjection.project(vec.get("block"), edges(vec.get("edges")));
    List<String> generated =
        Arrays.stream(dev.kpssos.contracts.generated.KeAssessmentLearnerProjection.class.getDeclaredFields())
            .filter(f -> !Modifier.isStatic(f.getModifiers()))
            .map(Field::getName)
            .toList();
    assertThat(view.toJson().keySet()).containsExactlyElementsOf(generated);
  }

  @Test
  void anIncomingEdgeAndADuplicateNeverChangeTheProjection() {
    JsonNode vec = GOLDEN.get("vectors").get(0);
    List<KeEdgeRow> rows = edges(vec.get("edges"));
    List<KeEdgeRow> reversed = new ArrayList<>(rows);
    java.util.Collections.reverse(reversed);
    assertThat(AssessmentDeliveryProjection.project(vec.get("block"), reversed)).isEqualTo(AssessmentDeliveryProjection.project(vec.get("block"), rows));
  }
}
