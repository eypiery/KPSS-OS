package dev.kpssos.platform.examcatalog.scoring;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.examcatalog.ExamCatalogIdentity;
import dev.kpssos.platform.examcatalog.scoring.ExamScoringPolicy.RuleKind;
import java.io.IOException;
import java.io.InputStream;
import java.util.Iterator;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * Reads the checked-in KPSS v1 scoring policy ({@value #KPSS_V1_RESOURCE}, W9-K; D-W9-1) into an {@link
 * ExamScoringPolicy}. A local classpath read only, never a provider or database connection.
 *
 * <p>Fail closed: the file is a closed object (an unknown or missing member is refused); integers must be JSON
 * integers; the stated {@code examVersionId} must equal {@link ExamCatalogIdentity#examVersionId} of the stated exam
 * code and version marker, so the file can never point the policy at a different version than it names.
 */
public final class BundledScoringPolicySource {

  public static final String KPSS_V1_RESOURCE = "/examcatalog/kpss_scoring_policy_v1.json";

  private static final Set<String> MEMBERS =
      Set.of("_meta", "examCode", "examVersionMarker", "examVersionId", "ruleKind", "wrongAnswersPerDeduction", "netScale", "provenance");

  private final ObjectMapper objectMapper;
  private final String resource;

  private BundledScoringPolicySource(ObjectMapper objectMapper, String resource) {
    this.objectMapper = Objects.requireNonNull(objectMapper, "objectMapper");
    this.resource = Objects.requireNonNull(resource, "resource");
  }

  /** The bundled KPSS v1 policy file. */
  public static BundledScoringPolicySource kpssV1(ObjectMapper objectMapper) {
    return new BundledScoringPolicySource(objectMapper, KPSS_V1_RESOURCE);
  }

  /** @return the policy the file defines (hash and deterministic id derived from its content). */
  public ExamScoringPolicy load() {
    return parse(readResource());
  }

  /** Package-private so the fail-closed parsing rules are directly testable. */
  static ExamScoringPolicy parse(JsonNode root) {
    if (root == null || !root.isObject()) {
      throw new IllegalStateException("scoring policy file must be a JSON object");
    }
    for (Iterator<String> names = root.fieldNames(); names.hasNext(); ) {
      String name = names.next();
      if (!MEMBERS.contains(name)) {
        throw new IllegalStateException("scoring policy file has an unknown member '" + name + "'");
      }
    }
    String examCode = requireText(root, "examCode");
    String marker = requireText(root, "examVersionMarker");
    UUID stated;
    try {
      stated = UUID.fromString(requireText(root, "examVersionId"));
    } catch (IllegalArgumentException e) {
      throw new IllegalStateException("scoring policy file examVersionId is not a UUID");
    }
    UUID derived = ExamCatalogIdentity.examVersionId(examCode, marker);
    if (!derived.equals(stated) || !stated.toString().equals(requireText(root, "examVersionId"))) {
      throw new IllegalStateException("scoring policy file examVersionId does not match its exam code and version marker");
    }
    RuleKind ruleKind;
    try {
      ruleKind = RuleKind.fromWire(requireText(root, "ruleKind"));
    } catch (IllegalArgumentException e) {
      throw new IllegalStateException("scoring policy file names an unknown ruleKind");
    }
    try {
      return ExamScoringPolicy.of(
          stated, ruleKind, requireInt(root, "wrongAnswersPerDeduction"), requireInt(root, "netScale"), requireText(root, "provenance"));
    } catch (IllegalArgumentException e) {
      throw new IllegalStateException("scoring policy file is invalid: " + e.getMessage());
    }
  }

  private JsonNode readResource() {
    try (InputStream in = BundledScoringPolicySource.class.getResourceAsStream(resource)) {
      if (in == null) {
        throw new IllegalStateException("scoring policy resource not found: " + resource);
      }
      return objectMapper.readTree(in);
    } catch (IOException e) {
      throw new IllegalStateException("cannot read scoring policy resource: " + resource, e);
    }
  }

  private static int requireInt(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value == null || !value.isInt()) {
      throw new IllegalStateException("scoring policy file is missing the integer member '" + field + "'");
    }
    return value.intValue();
  }

  private static String requireText(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value == null || !value.isTextual() || value.textValue().isEmpty()) {
      throw new IllegalStateException("scoring policy file is missing the string member '" + field + "'");
    }
    return value.textValue();
  }
}
