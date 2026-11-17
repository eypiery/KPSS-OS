package dev.kpssos.platform.knowledgeengine.delivery;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * One {@code ke-delivery-v1} delivery body (WAVE6_EXECUTION_BRIEF §4 W6-C {@code shared/knowledge-engine-delivery.v1.json}
 * "deliveryBody per kind"):
 *
 * <ul>
 *   <li>{@code concept}: the published concept body, verbatim;
 *   <li>{@code fact_node}: the published fact-node body, verbatim (it keeps {@code canonicalValue});
 *   <li>{@code block}: {@code {type, body}} — {@code body} is the verbatim block body, the assessment allow-list
 *       projection ({@code edges: []}), or the quiz allow-list {@code {quizAssessmentBlockIds, coverage}};
 *   <li>{@code page}: {@code {blocks: [{blockId, blockVersion, resolutionMode, contentVersionId, position}]}} — the
 *       ordered RESOLVED block content versions (frozen at projection time, C7).
 * </ul>
 *
 * @param artifactKind {@code concept} | {@code fact_node} | {@code block} | {@code page}
 * @param json the delivery body (a defensive deep copy; never mutate)
 * @param resolvedBlocks for a page, the resolved block content versions in composition order; empty otherwise
 */
public record DeliveryBody(String artifactKind, JsonNode json, List<PageBlockResolver.ResolvedBlock> resolvedBlocks) {

  public static final Set<String> ARTIFACT_KINDS = Set.of("concept", "fact_node", "block", "page");

  public DeliveryBody {
    if (artifactKind == null || !ARTIFACT_KINDS.contains(artifactKind)) {
      throw new IllegalArgumentException("unknown artifact kind");
    }
    Objects.requireNonNull(json, "json");
    json = json.deepCopy();
    resolvedBlocks = List.copyOf(resolvedBlocks == null ? List.of() : resolvedBlocks);
    if (!"page".equals(artifactKind) && !resolvedBlocks.isEmpty()) {
      throw new IllegalArgumentException("only a page has resolved blocks");
    }
  }

  /** A deep copy of the delivery body (callers may mutate it freely). */
  @Override
  public JsonNode json() {
    return json.deepCopy();
  }

  /** The RFC 8785 canonical JSON text of the delivery body (the bytes {@code deliveryHash} covers). */
  public String canonicalJson() {
    return KeCanonicalJson.canonicalize(json);
  }

  /** Never prints content. */
  @Override
  public String toString() {
    return "DeliveryBody[" + artifactKind + ", resolvedBlocks=" + resolvedBlocks.size() + "]";
  }
}
