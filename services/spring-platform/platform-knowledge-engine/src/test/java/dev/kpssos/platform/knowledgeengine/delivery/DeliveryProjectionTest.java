package dev.kpssos.platform.knowledgeengine.delivery;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentHash;
import dev.kpssos.platform.knowledgeengine.delivery.BlockDeliveryPolicy.Treatment;
import dev.kpssos.platform.knowledgeengine.delivery.BlockDeliveryPolicy.TypeRule;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.Deliverable;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.NotDeliverable;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.Reason;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * W6-K — the {@code ke-delivery-v1} projection (WAVE6_EXECUTION_BRIEF §2 T9, §4 W6-K) on the cross-runtime golden
 * {@code contracts/conformance/knowledge-engine.delivery-projection.v1.golden.json}: every vector yields exactly its
 * golden outcome, delivery body and {@code deliveryHash} (the TypeScript mirror is held to the same file); the 28
 * ratified types carry their recorded treatment with the Block_Types.md evidence line; the plane rule; assessments have
 * {@code edges: []}; the projection is pure and locale-free.
 */
class DeliveryProjectionTest {

  static final ObjectMapper JSON = new ObjectMapper();
  static final JsonNode GOLDEN = golden();

  static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      if (Files.isDirectory(dir.resolve("contracts/conformance"))) return dir;
      dir = dir.getParent();
    }
    throw new IllegalStateException("could not locate the repository root from " + Path.of("").toAbsolutePath());
  }

  static JsonNode golden() {
    try {
      return JSON.readTree(Files.readString(repoRoot().resolve("contracts/conformance/knowledge-engine.delivery-projection.v1.golden.json")));
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
  }

  static List<PageBlockResolver.BlockCvRow> rows(JsonNode arr) {
    List<PageBlockResolver.BlockCvRow> rows = new ArrayList<>();
    for (JsonNode r : arr) {
      JsonNode semver = r.get("legacySemver");
      rows.add(
          new PageBlockResolver.BlockCvRow(
              r.get("contentVersionId").asText(), r.get("blockId").asText(), r.get("publishSequence").asLong(), semver.isNull() ? null : semver.asText()));
    }
    return rows;
  }

  static DeliveryOutcome run(JsonNode vec) {
    return DeliveryProjection.project(vec.get("input").get("body"), rows(vec.get("input").get("blockCvRows")));
  }

  static JsonNode vector(String name) {
    for (JsonNode v : GOLDEN.get("vectors")) if (v.get("name").asText().equals(name)) return v;
    throw new IllegalArgumentException("no vector " + name);
  }

  @Test
  void theGoldenDeclaresTheProjectionVersionAndTheSentinelMarker() {
    assertThat(GOLDEN.get("deliveryProjectionVersion").asText()).isEqualTo(DeliveryProjection.PROJECTION_VERSION).isEqualTo("ke-delivery-v1");
    assertThat(GOLDEN.get("sentinelMarker").asText()).isEqualTo(DeliveryScan.SENTINEL_MARKER);
  }

  @Test
  void everyGoldenVectorYieldsExactlyItsGoldenOutcome() {
    int deliverable = 0;
    int held = 0;
    for (JsonNode vec : GOLDEN.get("vectors")) {
      String name = vec.get("name").asText();
      JsonNode expected = vec.get("expected");
      DeliveryOutcome out = run(vec);
      if ("DELIVERABLE".equals(expected.get("outcome").asText())) {
        assertThat(out).as(name).isInstanceOf(Deliverable.class);
        Deliverable d = (Deliverable) out;
        assertThat(d.deliveryBody().artifactKind()).as(name).isEqualTo(expected.get("artifactKind").asText());
        assertThat(d.deliveryBody().json()).as(name).isEqualTo(expected.get("deliveryBody"));
        assertThat(d.deliveryHash()).as(name).isEqualTo(expected.get("deliveryHash").asText());
        // the hash covers the canonical bytes of the delivery body, recomputed independently
        assertThat(KeContentHash.sha256Hex(KeCanonicalJson.canonicalize(expected.get("deliveryBody")))).as(name).isEqualTo(d.deliveryHash());
        assertThat(d.deliveryBody().canonicalJson()).as(name).isEqualTo(KeCanonicalJson.canonicalize(expected.get("deliveryBody")));
        List<JsonNode> resolved = new ArrayList<>();
        for (PageBlockResolver.ResolvedBlock b : d.deliveryBody().resolvedBlocks()) resolved.add(b.toJson());
        JsonNode resolvedJson = JSON.valueToTree(resolved);
        assertThat(resolvedJson).as(name).isEqualTo(expected.get("resolvedBlocks"));
        deliverable++;
      } else {
        assertThat(out).as(name).isInstanceOf(NotDeliverable.class);
        assertThat(((NotDeliverable) out).reason().name()).as(name).isEqualTo(expected.get("reason").asText());
        held++;
      }
    }
    assertThat(deliverable).isGreaterThanOrEqualTo(25);
    assertThat(held).isGreaterThanOrEqualTo(25);
  }

  @Test
  void theReasonSetIsTheGoldenVocabulary() {
    // every reason the golden uses is a Java reason (the TS mirror pins the same list in the same order)
    for (JsonNode vec : GOLDEN.get("vectors")) {
      JsonNode reason = vec.get("expected").get("reason");
      if (reason != null) assertThat(Reason.valueOf(reason.asText())).isNotNull();
    }
    assertThat(Reason.values()).extracting(Enum::name)
        .containsExactly(
            "INVALID_PUBLISHED_BODY", "UNKNOWN_BLOCK_TYPE", "PLANE_MISMATCH", "META_CONTENT_NOT_DELIVERABLE", "BLOCK_TYPE_HELD",
            "ASSESSMENT_PROJECTION_REJECTED", "QUIZ_PROJECTION_REJECTED", "FORBIDDEN_KEY", "SENTINEL_VALUE", "PAGE_BLOCK_MISSING",
            "PAGE_BLOCK_AMBIGUOUS", "PAGE_BLOCK_ROW_INVALID", "INVALID_INPUT");
  }

  @Test
  void the28RatifiedTypesAreTheCoreRegistryInOrder() throws Exception {
    String ts = Files.readString(repoRoot().resolve("src/db/schema/knowledge-engine/block.ts"));
    Matcher m = Pattern.compile("const RATIFIED_BLOCK_TYPES = \\[(.*?)\\] as const;", Pattern.DOTALL).matcher(ts);
    assertThat(m.find()).isTrue();
    List<String> core = new ArrayList<>();
    Matcher q = Pattern.compile("\"([a-z_]+)\"").matcher(m.group(1));
    while (q.find()) core.add(q.group(1));
    assertThat(core).hasSize(28);
    assertThat(BlockDeliveryPolicy.RATIFIED_TYPES).extracting(TypeRule::type).containsExactlyElementsOf(core);
  }

  @Test
  void theBreakdownIs1Plus1Plus3Plus23AndMatchesTheRecordedTypeTable() {
    Map<Treatment, Integer> counts = new EnumMap<>(Treatment.class);
    for (TypeRule r : BlockDeliveryPolicy.RATIFIED_TYPES) counts.merge(r.treatment(), 1, Integer::sum);
    assertThat(counts)
        .containsEntry(Treatment.ASSESSMENT_PROJECTION, 1)
        .containsEntry(Treatment.QUIZ_ALLOW_LIST, 1)
        .containsEntry(Treatment.HELD, 3)
        .containsEntry(Treatment.VERBATIM, 23);
    assertThat(BlockDeliveryPolicy.RATIFIED_TYPES.stream().filter(r -> r.treatment() == Treatment.HELD).map(TypeRule::type))
        .containsExactlyInAnyOrder("worked_example", "question_type", "common_mistake");
    JsonNode breakdown = GOLDEN.get("breakdown");
    assertThat(breakdown.get("ratified").asInt()).isEqualTo(28);
    assertThat(breakdown.get("assessmentProjection").asInt()).isEqualTo(1);
    assertThat(breakdown.get("quizAllowList").asInt()).isEqualTo(1);
    assertThat(breakdown.get("held").asInt()).isEqualTo(3);
    assertThat(breakdown.get("verbatim").asInt()).isEqualTo(23);

    JsonNode table = GOLDEN.get("typeTable");
    assertThat(table.size()).isEqualTo(28);
    for (int i = 0; i < 28; i++) {
      TypeRule r = BlockDeliveryPolicy.RATIFIED_TYPES.get(i);
      JsonNode row = table.get(i);
      assertThat(row.get("type").asText()).isEqualTo(r.type());
      assertThat(row.get("ratifiedPlane").asText()).as(r.type()).isEqualTo(r.ratifiedPlane());
      assertThat(row.get("treatment").asText()).as(r.type()).isEqualTo(r.treatment().name());
      assertThat(row.get("blockTypesRequiredFieldsLine").asInt()).as(r.type()).isEqualTo(r.requiredFieldsLine());
      List<String> fields = new ArrayList<>();
      row.get("requiredFields").forEach(f -> fields.add(f.asText()));
      assertThat(fields).as(r.type()).containsExactlyElementsOf(r.requiredFields());
      // the outcome follows the treatment: delivered unless held (the plane rule holds question_type first)
      String expected = r.treatment() == Treatment.HELD ? "NOT_DELIVERABLE" : "DELIVERABLE";
      assertThat(row.get("expectedOutcome").asText()).as(r.type()).isEqualTo(expected);
      DeliveryOutcome out = run(vector(row.get("vector").asText()));
      assertThat(out.isDeliverable()).as(r.type()).isEqualTo(r.treatment() != Treatment.HELD);
      if (out instanceof NotDeliverable nd) {
        assertThat(nd.reason())
            .as(r.type())
            .isEqualTo("question_type".equals(r.type()) ? Reason.META_CONTENT_NOT_DELIVERABLE : Reason.BLOCK_TYPE_HELD);
      }
    }
  }

  @Test
  void eachRatifiedTypeFixtureCarriesItsRatifiedPlaneAndRequiredFields() {
    for (TypeRule r : BlockDeliveryPolicy.RATIFIED_TYPES) {
      JsonNode block = vector("type-" + r.type()).get("input").get("body");
      assertThat(block.get("type").asText()).isEqualTo(r.type());
      assertThat(block.get("plane").asText()).as(r.type()).isEqualTo(r.ratifiedPlane());
      for (String field : r.requiredFields()) assertThat(block.get("body").has(field)).as(r.type() + "." + field).isTrue();
    }
    assertThat(BlockDeliveryPolicy.RATIFIED_TYPES.stream().filter(r -> r.ratifiedPlane().equals(BlockDeliveryPolicy.META_CONTENT)).map(TypeRule::type))
        .containsExactlyInAnyOrder("quiz", "question_type");
  }

  @Test
  void everyEvidenceLineIsTheTypesRequiredFieldsLineInBlockTypesMd() throws Exception {
    List<String> doc = Files.readAllLines(repoRoot().resolve("docs/knowledge-engine/Block_Types.md"));
    for (TypeRule r : BlockDeliveryPolicy.RATIFIED_TYPES) {
      String line = doc.get(r.requiredFieldsLine() - 1);
      assertThat(line).as(r.type()).startsWith("**Required Fields.**");
      // the line sits inside the type's own section
      int heading = r.requiredFieldsLine() - 1;
      while (heading >= 0 && !doc.get(heading).startsWith("### ")) heading--;
      assertThat(doc.get(heading)).as(r.type()).contains("`" + r.type() + "`");
      for (String field : r.requiredFields()) assertThat(line).as(r.type()).contains("`" + field + "`");
    }
    // the plane table (Block Types §5.10) names exactly quiz and question_type on the Meta-Content Plane
    assertThat(doc.get(238)).startsWith("| **Meta-Content Plane**").contains("`question_type`").contains("`quiz`");
  }

  @Test
  void noVerbatimTypesRatifiedRequiredFieldHitsTheForbiddenSetAndEveryProjectedOrHeldKnowledgeTypeDoes() {
    for (TypeRule r : BlockDeliveryPolicy.RATIFIED_TYPES) {
      boolean hit = r.requiredFields().stream().anyMatch(DeliveryScan::isForbiddenKey);
      switch (r.treatment()) {
        case VERBATIM -> assertThat(hit).as(r.type()).isFalse();
        case ASSESSMENT_PROJECTION, QUIZ_ALLOW_LIST -> assertThat(hit).as(r.type()).isTrue();
        case HELD -> assertThat(hit || r.ratifiedPlane().equals(BlockDeliveryPolicy.META_CONTENT)).as(r.type()).isTrue();
      }
    }
  }

  @Test
  void thePlaneRuleFailsClosedOnBothPlaneKeyedCases() {
    DeliveryOutcome definitionOnMeta = run(vector("plane-definition-on-meta-content"));
    assertThat(definitionOnMeta).isEqualTo(new NotDeliverable(Reason.PLANE_MISMATCH, "definition is ratified on knowledge"));
    DeliveryOutcome quizOnKnowledge = run(vector("plane-quiz-on-knowledge"));
    assertThat(quizOnKnowledge).isEqualTo(new NotDeliverable(Reason.PLANE_MISMATCH, "quiz is ratified on meta_content"));
    // the same bodies on their ratified planes are deliverable
    assertThat(run(vector("type-definition")).isDeliverable()).isTrue();
    assertThat(run(vector("type-quiz")).isDeliverable()).isTrue();
  }

  @Test
  void anAssessmentIsProjectedWithAnEmptyEdgeList() {
    Deliverable d = (Deliverable) run(vector("type-assessment"));
    JsonNode body = d.deliveryBody().json().get("body");
    assertThat(d.deliveryBody().json().get("type").asText()).isEqualTo("assessment");
    assertThat(body.get("edges").isArray()).isTrue();
    assertThat(body.get("edges").size()).isZero();
    assertThat(body.has("correct_answer")).isFalse();
    assertThat(body.has("answer_rationale")).isFalse();
  }

  @Test
  void aQuizIsTheAllowListWithoutScoringPolicy() {
    JsonNode vec = vector("type-quiz");
    Deliverable d = (Deliverable) run(vec);
    JsonNode body = d.deliveryBody().json().get("body");
    List<String> names = new ArrayList<>();
    body.properties().forEach(e -> names.add(e.getKey()));
    assertThat(names).containsExactlyInAnyOrder("quizAssessmentBlockIds", "coverage");
    assertThat(body.get("quizAssessmentBlockIds")).isEqualTo(vec.get("input").get("body").get("quizAssessmentBlockIds"));
    assertThat(body.get("coverage")).isEqualTo(vec.get("input").get("body").get("body").get("coverage"));
  }

  @Test
  void conceptAndFactNodeAreVerbatimAndBlockRowsAreOnlyForPages() {
    for (String name : List.of("kind-concept", "kind-fact-node")) {
      JsonNode vec = vector(name);
      Deliverable d = (Deliverable) run(vec);
      assertThat(d.deliveryBody().json()).as(name).isEqualTo(vec.get("input").get("body"));
    }
    assertThat(((Deliverable) run(vector("kind-fact-node"))).deliveryBody().json().get("canonicalValue").asText()).isEqualTo("1839");
    assertThat(run(vector("rows-for-non-page-invalid-input"))).isInstanceOf(NotDeliverable.class);
    assertThat(((NotDeliverable) run(vector("rows-for-non-page-invalid-input"))).reason()).isEqualTo(Reason.INVALID_INPUT);
  }

  @Test
  void theProjectionIsPureDeterministicAndDoesNotMutateItsInput() {
    for (JsonNode vec : GOLDEN.get("vectors")) {
      JsonNode before = vec.get("input").deepCopy();
      DeliveryOutcome a = run(vec);
      DeliveryOutcome b = run(vec);
      assertThat(vec.get("input")).isEqualTo(before);
      assertThat(a).isEqualTo(b);
      if (a instanceof Deliverable d) {
        // a caller mutating the returned json never changes the outcome
        JsonNode copy = d.deliveryBody().json();
        if (copy instanceof ObjectNode o) o.put("tampered", true);
        assertThat(d.deliveryBody().json().has("tampered")).isFalse();
        assertThat(d.toString()).doesNotContain("LEAK").doesNotContain("Tanzimat");
      }
    }
  }

  @Test
  void theScanIsLocaleFreeUnderTrTr() {
    Locale saved = Locale.getDefault();
    try {
      Locale.setDefault(Locale.forLanguageTag("tr-TR"));
      assertThat(DeliveryScan.isForbiddenKey("IS_CORRECT")).isTrue();
      assertThat(DeliveryScan.isForbiddenKey("EXPLANATION")).isTrue();
      assertThat(DeliveryScan.isForbiddenKey("Explanation")).isTrue();
      assertThat(DeliveryScan.carriesSentinel("ke-leak-canary-x")).isTrue();
      assertThat(DeliveryScan.carriesSentinel("KE-LEAK-CANARY-X")).isTrue();
      for (JsonNode vec : GOLDEN.get("vectors")) {
        DeliveryOutcome out = run(vec);
        String expected = vec.get("expected").get("outcome").asText();
        assertThat(out.isDeliverable()).as(vec.get("name").asText()).isEqualTo("DELIVERABLE".equals(expected));
      }
    } finally {
      Locale.setDefault(saved);
    }
  }

  @Test
  void anInvalidPublishedBodyIsNeverProjected() {
    assertThat(DeliveryProjection.project(null)).isEqualTo(new NotDeliverable(Reason.INVALID_PUBLISHED_BODY, "not a valid closed published body"));
    assertThat(DeliveryProjection.project(JSON.createObjectNode())).isInstanceOf(NotDeliverable.class);
    assertThat(((NotDeliverable) run(vector("invalid-published-body-extra-key"))).reason()).isEqualTo(Reason.INVALID_PUBLISHED_BODY);
  }
}
