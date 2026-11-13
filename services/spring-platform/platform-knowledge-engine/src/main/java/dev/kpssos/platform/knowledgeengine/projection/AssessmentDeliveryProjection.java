package dev.kpssos.platform.knowledgeengine.projection;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Pattern;

/**
 * The learner-safe projection of one published Knowledge Engine {@code assessment} block (WAVE5_EXECUTION_BRIEF §4
 * "W5-M", owner decision D3: {@code correct_answer} stays in the KE {@code assessment} block body and learners get this
 * ALLOW-LIST projection only). Contract {@code question-delivery.v1.json#KeAssessmentLearnerProjection} (CLOSED at
 * every level); golden vectors {@code contracts/conformance/question-delivery.ke-assessment-projection.v1.golden.json},
 * mirrored by the TypeScript {@code projectKeAssessmentForLearner}.
 *
 * <p>Kept: the block id and version, {@code body.stem}, the option TEXTS of {@code body.options} in the authored order (a
 * string option, or the {@code text} of an object option), {@code body.measured_lo}, {@code body.difficulty}, and the
 * block's OUTGOING edges of the learner types requires / relatedTo / elaborates / exampleOf (de-duplicated, sorted by edge type then
 * target id as UTF-16 code units). Dropped: everything else — {@code correct_answer}, {@code answer_rationale}, solution
 * references ({@code worked_example}), distractor metadata, every other option member (a correctness flag, a per-option
 * rationale, a misconception link) — and every {@code misconception} edge, which ties a distractor to the misconception it
 * encodes and so reveals which options are wrong.
 *
 * <p>Pure and stateless: the caller supplies the published block body (a {@code KePublishedBlockBody}) and the block's
 * edge rows; no IO happens here.
 */
public final class AssessmentDeliveryProjection {

  /** The only block type with a learner projection (Block Types §9.1). */
  public static final String BLOCK_TYPE = "assessment";

  /** The learner edge allow-list (contract {@code KeAssessmentLearnerEdgeType}, in order). */
  public static final List<String> LEARNER_EDGE_TYPES = List.of("requires", "relatedTo", "elaborates", "exampleOf");


  /** At most this many options (the Question Bank bound). */
  public static final int MAX_OPTIONS = 11;

  private static final Set<String> LEARNER_EDGES = Set.copyOf(LEARNER_EDGE_TYPES);
  private static final Pattern LOWER_UUID = Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");
  private static final Pattern SEMVER = Pattern.compile("^[0-9]+\\.[0-9]+\\.[0-9]+$");

  private AssessmentDeliveryProjection() {}

  /** One learner edge of the projection. */
  public record DeliveryEdge(String edgeType, String toId) {}

  /** The projection value (contract {@code KeAssessmentLearnerProjection}). */
  public record View(String blockId, String version, String stem, List<String> options, String measuredLo, String difficulty, List<DeliveryEdge> edges) {

    public View {
      options = List.copyOf(options);
      edges = List.copyOf(edges);
    }

    /** The contract JSON object, members in the contract order. */
    public Map<String, Object> toJson() {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("blockId", blockId);
      m.put("blockType", BLOCK_TYPE);
      m.put("version", version);
      m.put("stem", stem);
      List<Map<String, Object>> opts = new ArrayList<>();
      for (String text : options) opts.add(Map.of("text", text));
      m.put("options", opts);
      m.put("measuredLo", measuredLo);
      m.put("difficulty", difficulty);
      List<Map<String, Object>> es = new ArrayList<>();
      for (DeliveryEdge e : edges) {
        Map<String, Object> em = new LinkedHashMap<>();
        em.put("edgeType", e.edgeType());
        em.put("toId", e.toId());
        es.add(em);
      }
      m.put("edges", es);
      return m;
    }

    /** Never prints block content. */
    @Override
    public String toString() {
      return "AssessmentDeliveryProjection.View[" + blockId + "@" + version + "]";
    }
  }

  /**
   * Projects one published block and its edge rows.
   *
   * @param block a {@code KePublishedBlockBody} JSON object ({@code kind}, {@code artifactId}, {@code type}, {@code
   *     version}, {@code body}; other members are ignored)
   * @param edges the block's edge rows (incoming rows and non-learner types are dropped)
   * @throws IllegalArgumentException when the block cannot be projected for learners: not a block, not an {@code
   *     assessment}, a malformed id or version, a non-object body, a missing or empty stem, malformed options, a
   *     non-string {@code measured_lo} / {@code difficulty}, or a malformed edge row. The message never echoes body values.
   */
  public static View project(JsonNode block, List<KeEdgeRow> edges) {
    Objects.requireNonNull(edges, "edges");
    if (block == null || !block.isObject() || !"block".equals(text(block.get("kind")))) throw reject("not a published KE block");
    if (!BLOCK_TYPE.equals(text(block.get("type")))) throw reject("only an assessment block has a learner projection");
    String blockId = text(block.get("artifactId"));
    if (blockId == null || !LOWER_UUID.matcher(blockId).matches()) throw reject("block.artifactId must be a lowercase UUID");
    String version = text(block.get("version"));
    if (version == null || !SEMVER.matcher(version).matches()) throw reject("block.version must be a semver");
    JsonNode body = block.get("body");
    if (body == null || !body.isObject()) throw reject("an assessment body must be an object");
    String stem = text(body.get("stem"));
    if (stem == null || stem.isEmpty()) throw reject("an assessment body needs a non-empty stem");
    List<String> options = options(body.get("options"));
    String measuredLo = optionalText(body, "measured_lo");
    String difficulty = optionalText(body, "difficulty");

    TreeMap<String, DeliveryEdge> kept = new TreeMap<>(Comparator.naturalOrder());
    for (KeEdgeRow e : edges) {
      if (e == null || !isLowerUuid(e.fromId()) || !isLowerUuid(e.toId()) || e.edgeType() == null) {
        throw reject("a KE edge needs lowercase from / to ids and a type");
      }
      if (!e.fromId().equals(blockId) || !LEARNER_EDGES.contains(e.edgeType())) continue;
      // edgeType then toId, compared as UTF-16 code units (String.compareTo); U+0000 sorts before every id character
      kept.put(e.edgeType() + '\u0000' + e.toId(), new DeliveryEdge(e.edgeType(), e.toId()));
    }
    return new View(blockId, version, stem, options, measuredLo, difficulty, new ArrayList<>(kept.values()));
  }

  private static List<String> options(JsonNode raw) {
    if (raw == null || raw.isNull()) return List.of();
    if (!raw.isArray() || raw.size() > MAX_OPTIONS) throw reject("assessment body.options must be an array of at most " + MAX_OPTIONS + " options");
    List<String> texts = new ArrayList<>();
    for (JsonNode o : raw) {
      String t = o.isTextual() ? o.asText() : o.isObject() ? text(o.get("text")) : null;
      if (t == null || t.isEmpty()) throw reject("an assessment option must be a non-empty string or an object with a non-empty text");
      texts.add(t);
    }
    return texts;
  }

  private static String optionalText(JsonNode body, String field) {
    JsonNode v = body.get(field);
    if (v == null || v.isNull()) return null;
    if (!v.isTextual()) throw reject("assessment body." + field + " must be a string or null");
    return v.asText();
  }

  private static String text(JsonNode node) {
    return node != null && node.isTextual() ? node.asText() : null;
  }

  private static boolean isLowerUuid(String s) {
    return s != null && LOWER_UUID.matcher(s).matches();
  }

  private static IllegalArgumentException reject(String why) {
    return new IllegalArgumentException(why);
  }
}
