package dev.kpssos.platform.knowledgeengine.canonical;

import com.fasterxml.jackson.databind.JsonNode;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * The closed W5-C published-body contract ({@code shared/knowledge-engine.v1.json#/$defs/KePublished*Body}) as a runtime
 * predicate, including every producer ordering guarantee JSON Schema cannot express — the Java port of the TypeScript
 * {@code isKePublishedArtifactBody} ({@code packages/contracts/src/knowledge-engine-contracts.ts}). A body that fails it
 * is never hashed ({@link KeContentHash#contentHash(JsonNode)} fails closed), so a malformed body can never produce a
 * "valid-looking" {@code content_hash}.
 *
 * <p>Rules: EXACTLY the kind's fields (all required, no other key); lowercase-UUID ids; enum members from the KE
 * vocabulary; semver {@code MAJOR.MINOR.PATCH}; id SETS strictly ascending by lowercase UUID text; concept aliases
 * strictly ascending by UTF-16 code units; block {@code factRefs} strictly ascending by {@code factNodeId};
 * {@code quizAssessmentBlockIds} a duplicate-free id list in composition order for a {@code quiz} block and
 * {@code null} for every other block type; page {@code blocks} in composition order (never sorted); the whole body
 * RFC 8785-canonicalizable.
 */
public final class KePublishedBodies {

  private KePublishedBodies() {}

  // matches() is a whole-input match, so no anchors are needed (and none can admit a trailing newline)
  private static final Pattern LOWER_UUID = Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
  private static final Pattern SEMVER = Pattern.compile("[0-9]+\\.[0-9]+\\.[0-9]+");

  /** {@code KeSubject}, in the Core order. */
  public static final List<String> SUBJECTS = List.of("matematik", "tarih", "cografya", "vatandaslik", "turkce");
  /** {@code KeVolatilityTier}. */
  public static final List<String> VOLATILITY_TIERS = List.of("stable", "slow", "fast");
  /** {@code KeResolutionMode}. */
  public static final List<String> RESOLUTION_MODES = List.of("pinned", "tracking");
  /** {@code KeBlockPlane}. */
  public static final List<String> BLOCK_PLANES = List.of("knowledge", "meta_content");

  public static final List<String> CONCEPT_FIELDS =
      List.of("kind", "artifactId", "canonicalName", "shortDefinition", "subject", "aliases", "redirectToConceptId");
  public static final List<String> FACT_NODE_FIELDS = List.of("kind", "artifactId", "conceptId", "volatilityTier", "version", "canonicalValue");
  public static final List<String> BLOCK_FIELDS =
      List.of(
          "kind",
          "artifactId",
          "type",
          "plane",
          "subject",
          "scope",
          "supportsRef",
          "version",
          "body",
          "learningObjectiveIds",
          "conceptIds",
          "factRefs",
          "quizAssessmentBlockIds");
  public static final List<String> PAGE_FIELDS = List.of("kind", "artifactId", "scope", "learningObjectiveIds", "blocks");

  /** A lowercase RFC 4122-shaped UUID text ({@code KeLowerUuid}). */
  public static boolean isLowerUuid(JsonNode node) {
    return node != null && node.isTextual() && LOWER_UUID.matcher(node.textValue()).matches();
  }

  /** A lowercase RFC 4122-shaped UUID text ({@code KeLowerUuid}). */
  public static boolean isLowerUuid(String value) {
    return value != null && LOWER_UUID.matcher(value).matches();
  }

  /** {@code KeSemver}: {@code MAJOR.MINOR.PATCH}, digits only. */
  public static boolean isSemver(JsonNode node) {
    return node != null && node.isTextual() && SEMVER.matcher(node.textValue()).matches();
  }

  /** True iff {@code body} is EXACTLY ONE of the four closed published bodies, with every producer ordering guarantee. */
  public static boolean isPublishedArtifactBody(JsonNode body) {
    if (body == null || !body.isObject()) {
      return false;
    }
    JsonNode kind = body.get("kind");
    if (kind == null || !kind.isTextual()) {
      return false;
    }
    return switch (kind.textValue()) {
      case "concept" -> isConceptBody(body);
      case "fact_node" -> isFactNodeBody(body);
      case "block" -> isBlockBody(body);
      case "page" -> isPageBody(body);
      default -> false;
    };
  }

  public static boolean isConceptBody(JsonNode v) {
    if (!hasExactKeys(v, CONCEPT_FIELDS)) {
      return false;
    }
    if (!"concept".equals(text(v, "kind")) || !isLowerUuid(v.get("artifactId"))) {
      return false;
    }
    if (!v.get("canonicalName").isTextual() || !v.get("shortDefinition").isTextual()) {
      return false;
    }
    if (!oneOf(SUBJECTS, v.get("subject"))) {
      return false;
    }
    JsonNode aliases = v.get("aliases");
    if (!aliases.isArray()) {
      return false;
    }
    for (JsonNode alias : aliases) {
      if (!alias.isTextual()) {
        return false;
      }
    }
    if (!isStrictlyAscending(aliases)) {
      return false;
    }
    if (!isLowerUuidOrNull(v.get("redirectToConceptId"))) {
      return false;
    }
    return KeCanonicalJson.isCanonicalizable(v);
  }

  public static boolean isFactNodeBody(JsonNode v) {
    if (!hasExactKeys(v, FACT_NODE_FIELDS)) {
      return false;
    }
    if (!"fact_node".equals(text(v, "kind")) || !isLowerUuid(v.get("artifactId")) || !isLowerUuid(v.get("conceptId"))) {
      return false;
    }
    if (!oneOf(VOLATILITY_TIERS, v.get("volatilityTier")) || !isSemver(v.get("version"))) {
      return false;
    }
    if (!v.get("canonicalValue").isTextual()) {
      return false;
    }
    return KeCanonicalJson.isCanonicalizable(v);
  }

  public static boolean isBlockBody(JsonNode v) {
    if (!hasExactKeys(v, BLOCK_FIELDS)) {
      return false;
    }
    if (!"block".equals(text(v, "kind")) || !isLowerUuid(v.get("artifactId"))) {
      return false;
    }
    JsonNode type = v.get("type");
    if (!type.isTextual() || type.textValue().isEmpty()) {
      return false;
    }
    if (!oneOf(BLOCK_PLANES, v.get("plane")) || !oneOf(SUBJECTS, v.get("subject")) || !v.get("scope").isTextual()) {
      return false;
    }
    if (!isLowerUuidOrNull(v.get("supportsRef")) || !isSemver(v.get("version"))) {
      return false;
    }
    // `body` is the open slot: any JSON value (null included) — present by hasExactKeys.
    if (!isSortedLowerUuidSet(v.get("learningObjectiveIds")) || !isSortedLowerUuidSet(v.get("conceptIds"))) {
      return false;
    }
    JsonNode factRefs = v.get("factRefs");
    if (!factRefs.isArray()) {
      return false;
    }
    String previous = null;
    for (JsonNode ref : factRefs) {
      if (!hasExactKeys(ref, List.of("factNodeId", "resolutionMode"))
          || !isLowerUuid(ref.get("factNodeId"))
          || !oneOf(RESOLUTION_MODES, ref.get("resolutionMode"))) {
        return false;
      }
      String id = ref.get("factNodeId").textValue();
      if (previous != null && KeCanonicalJson.compareUtf16(previous, id) >= 0) {
        return false;
      }
      previous = id;
    }
    JsonNode quiz = v.get("quizAssessmentBlockIds");
    if ("quiz".equals(type.textValue())) {
      if (!quiz.isArray()) {
        return false;
      }
      Set<String> seen = new HashSet<>();
      for (JsonNode id : quiz) {
        if (!isLowerUuid(id) || !seen.add(id.textValue())) {
          return false;
        }
      }
    } else if (!quiz.isNull()) {
      return false;
    }
    return KeCanonicalJson.isCanonicalizable(v);
  }

  public static boolean isPageBody(JsonNode v) {
    if (!hasExactKeys(v, PAGE_FIELDS)) {
      return false;
    }
    if (!"page".equals(text(v, "kind")) || !isLowerUuid(v.get("artifactId")) || !v.get("scope").isTextual()) {
      return false;
    }
    if (!isSortedLowerUuidSet(v.get("learningObjectiveIds"))) {
      return false;
    }
    JsonNode blocks = v.get("blocks");
    if (!blocks.isArray()) {
      return false;
    }
    for (JsonNode block : blocks) {
      if (!hasExactKeys(block, List.of("blockId", "blockVersion", "resolutionMode"))
          || !isLowerUuid(block.get("blockId"))
          || !isSemver(block.get("blockVersion"))
          || !oneOf(RESOLUTION_MODES, block.get("resolutionMode"))) {
        return false;
      }
    }
    return KeCanonicalJson.isCanonicalizable(v);
  }

  // -------------------------------------------------------------------------------------------------------------------

  private static String text(JsonNode v, String field) {
    JsonNode node = v.get(field);
    return node != null && node.isTextual() ? node.textValue() : null;
  }

  private static boolean hasExactKeys(JsonNode v, List<String> keys) {
    if (v == null || !v.isObject() || v.size() != keys.size()) {
      return false;
    }
    for (String key : keys) {
      JsonNode member = v.get(key);
      if (member == null || member.isMissingNode()) {
        return false;
      }
    }
    return true;
  }

  private static boolean oneOf(List<String> values, JsonNode node) {
    return node != null && node.isTextual() && values.contains(node.textValue());
  }

  private static boolean isLowerUuidOrNull(JsonNode node) {
    return node != null && (node.isNull() || isLowerUuid(node));
  }

  private static boolean isStrictlyAscending(JsonNode textArray) {
    String previous = null;
    for (JsonNode element : textArray) {
      String current = element.textValue();
      if (previous != null && KeCanonicalJson.compareUtf16(previous, current) >= 0) {
        return false;
      }
      previous = current;
    }
    return true;
  }

  private static boolean isSortedLowerUuidSet(JsonNode node) {
    if (node == null || !node.isArray()) {
      return false;
    }
    for (JsonNode element : node) {
      if (!isLowerUuid(element)) {
        return false;
      }
    }
    return isStrictlyAscending(node);
  }
}
