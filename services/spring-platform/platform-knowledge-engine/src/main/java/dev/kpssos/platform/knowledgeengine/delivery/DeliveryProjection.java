package dev.kpssos.platform.knowledgeengine.delivery;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentHash;
import dev.kpssos.platform.knowledgeengine.canonical.KePublishedBodies;
import dev.kpssos.platform.knowledgeengine.delivery.BlockDeliveryPolicy.TypeRule;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.Deliverable;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.NotDeliverable;
import dev.kpssos.platform.knowledgeengine.delivery.DeliveryOutcome.Reason;
import dev.kpssos.platform.knowledgeengine.projection.AssessmentDeliveryProjection;
import java.util.List;
import java.util.Objects;

/**
 * The fail-closed Knowledge Engine delivery projection {@code ke-delivery-v1} (WAVE6_EXECUTION_BRIEF §1 C6/C7, §2 T9,
 * §4 W6-K; owner decision D-W6-6). A published KE content-version body is NOT learner-safe (an assessment block keeps
 * {@code correct_answer} / {@code answer_rationale}, decision D3), so every kind and every block type goes through this
 * projection in Spring and no answer material crosses into the Node delivery plane.
 *
 * <p>Input = the published CV body only (plus, for a page, the candidate block-CV rows for {@link PageBlockResolver}).
 * NO edge rows: {@code knowledge_engine.edge} is mutable and not part of the published body, so an assessment is
 * projected with an empty edge list ({@code edges: []}) and the {@code deliveryBody} is a pure function of the published
 * body (C7).
 *
 * <ul>
 *   <li>{@code concept}: verbatim. {@code fact_node}: verbatim (keeps {@code canonicalValue}).
 *   <li>{@code page}: {@code {blocks: [...]}} — the ordered resolved block content versions ({@link PageBlockResolver}).
 *   <li>{@code block}: unknown type → {@link Reason#UNKNOWN_BLOCK_TYPE}; then the PLANE RULE (Block Types §5.10): a
 *       {@code plane} different from the type's ratified plane → {@link Reason#PLANE_MISMATCH}, and every {@code
 *       meta_content} block except {@code quiz} → {@link Reason#META_CONTENT_NOT_DELIVERABLE}; then by type ({@link
 *       BlockDeliveryPolicy}): {@code assessment} → {@link AssessmentDeliveryProjection} with no edges; {@code quiz} →
 *       {@code {quizAssessmentBlockIds, coverage}} ({@code scoring_policy} dropped; the ids are the published body's
 *       {@code quizAssessmentBlockIds}, i.e. the realized {@code assessment_refs} in composition order); {@code
 *       worked_example}, {@code common_mistake} → {@link Reason#BLOCK_TYPE_HELD}; the other 23 → {@code {type, body}}
 *       with the verbatim body.
 *   <li>every delivery body (every kind) then passes {@link DeliveryScan}: a forbidden key → {@link Reason#FORBIDDEN_KEY},
 *       a leak-canary sentinel → {@link Reason#SENTINEL_VALUE}.
 * </ul>
 *
 * <p>{@code deliveryHash} = lowercase hex sha256 of the RFC 8785 canonical JSON of the delivery body ({@link
 * KeContentHash#canonicalSha256(Object)}). The TypeScript mirror {@code projectKeForDelivery} ({@code
 * packages/contracts/src/knowledge-engine-delivery.ts}) is held to the same golden ({@code
 * contracts/conformance/knowledge-engine.delivery-projection.v1.golden.json}). Pure and stateless; no IO.
 */
public final class DeliveryProjection {

  /** The projection version carried by every delivery artifact. */
  public static final String PROJECTION_VERSION = "ke-delivery-v1";

  private static final JsonNodeFactory NODES = JsonNodeFactory.instance;
  private static final ObjectMapper MAPPER = new ObjectMapper();

  private DeliveryProjection() {}

  /**
   * Projects a published {@code concept}, {@code fact_node} or {@code block} body. A page needs its block rows: use
   * {@link #project(JsonNode, List)}.
   */
  public static DeliveryOutcome project(JsonNode publishedBody) {
    return project(publishedBody, List.of());
  }

  /**
   * Projects one published content-version body.
   *
   * @param publishedBody a {@code KePublishedArtifactBody} (the stored {@code content_version.body})
   * @param blockCvRows for a page, the candidate block content-version rows of its pinned blocks; must be empty for any
   *     other kind
   */
  public static DeliveryOutcome project(JsonNode publishedBody, List<PageBlockResolver.BlockCvRow> blockCvRows) {
    Objects.requireNonNull(blockCvRows, "blockCvRows");
    if (!KePublishedBodies.isPublishedArtifactBody(publishedBody)) {
      return new NotDeliverable(Reason.INVALID_PUBLISHED_BODY, "not a valid closed published body");
    }
    String kind = publishedBody.get("kind").textValue();
    if (!"page".equals(kind) && !blockCvRows.isEmpty()) {
      return new NotDeliverable(Reason.INVALID_INPUT, "block rows are only accepted for a page");
    }
    return switch (kind) {
      case "concept", "fact_node" -> seal(kind, publishedBody.deepCopy(), List.of());
      case "block" -> projectBlock(publishedBody);
      case "page" -> projectPage(publishedBody, blockCvRows);
      default -> new NotDeliverable(Reason.INVALID_PUBLISHED_BODY, "unknown kind");
    };
  }

  private static DeliveryOutcome projectBlock(JsonNode block) {
    String type = block.get("type").textValue();
    TypeRule rule = BlockDeliveryPolicy.ruleFor(type).orElse(null);
    if (rule == null) return new NotDeliverable(Reason.UNKNOWN_BLOCK_TYPE, "unratified block type");
    String plane = block.get("plane").textValue();
    if (!rule.ratifiedPlane().equals(plane)) return new NotDeliverable(Reason.PLANE_MISMATCH, type + " is ratified on " + rule.ratifiedPlane());
    if (BlockDeliveryPolicy.META_CONTENT.equals(plane) && !"quiz".equals(type)) {
      return new NotDeliverable(Reason.META_CONTENT_NOT_DELIVERABLE, type);
    }
    JsonNode body;
    switch (rule.treatment()) {
      case ASSESSMENT_PROJECTION -> {
        try {
          AssessmentDeliveryProjection.View view = AssessmentDeliveryProjection.project(block, List.of());
          body = MAPPER.valueToTree(view.toJson());
        } catch (IllegalArgumentException e) {
          return new NotDeliverable(Reason.ASSESSMENT_PROJECTION_REJECTED, e.getMessage());
        }
      }
      case QUIZ_ALLOW_LIST -> {
        JsonNode raw = block.get("body");
        if (raw == null || !raw.isObject() || !raw.has("coverage")) {
          return new NotDeliverable(Reason.QUIZ_PROJECTION_REJECTED, "a quiz body must be an object with coverage");
        }
        ObjectNode quiz = NODES.objectNode();
        quiz.set("quizAssessmentBlockIds", block.get("quizAssessmentBlockIds").deepCopy());
        quiz.set("coverage", raw.get("coverage").deepCopy());
        body = quiz;
      }
      case HELD -> {
        return new NotDeliverable(Reason.BLOCK_TYPE_HELD, type);
      }
      case VERBATIM -> body = block.get("body").deepCopy();
      default -> throw new IllegalStateException("unhandled treatment");
    }
    ObjectNode out = NODES.objectNode();
    out.put("type", type);
    out.set("body", body);
    return seal("block", out, List.of());
  }

  private static DeliveryOutcome projectPage(JsonNode page, List<PageBlockResolver.BlockCvRow> rows) {
    PageBlockResolver.Resolution resolution = PageBlockResolver.resolve(PageBlockResolver.pinsOf(page), rows);
    if (resolution instanceof PageBlockResolver.Unresolved u) return new NotDeliverable(u.reason(), u.detail());
    List<PageBlockResolver.ResolvedBlock> blocks = ((PageBlockResolver.Resolved) resolution).blocks();
    ObjectNode out = NODES.objectNode();
    ArrayNode arr = out.putArray("blocks");
    for (PageBlockResolver.ResolvedBlock b : blocks) arr.add(b.toJson());
    return seal("page", out, blocks);
  }

  private static DeliveryOutcome seal(String kind, JsonNode deliveryBody, List<PageBlockResolver.ResolvedBlock> resolved) {
    List<String> keys = DeliveryScan.forbiddenKeys(deliveryBody);
    if (!keys.isEmpty()) return new NotDeliverable(Reason.FORBIDDEN_KEY, String.join(",", keys));
    List<String> sentinels = DeliveryScan.sentinelPaths(deliveryBody);
    if (!sentinels.isEmpty()) return new NotDeliverable(Reason.SENTINEL_VALUE, String.join(",", sentinels));
    return new Deliverable(new DeliveryBody(kind, deliveryBody, resolved), KeContentHash.canonicalSha256(deliveryBody));
  }
}
