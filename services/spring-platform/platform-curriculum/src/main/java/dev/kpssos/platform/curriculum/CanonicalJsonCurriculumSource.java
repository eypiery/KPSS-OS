package dev.kpssos.platform.curriculum;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The ONLY {@code src/main} implementation of {@link LegacyCurriculumSource} (W3-B — the same
 * "port now, real cutover-time adapter later" discipline as Account Lifecycle's W2-C {@code
 * AuthorizedIdentityEnumeration}). Reads the real, checked-in canonical curriculum content —
 * {@code docs/master-program/KPSS_OS_topics_v1_0.json}, bundled verbatim as a classpath resource
 * at {@value #RESOURCE_PATH} — the exact same source {@code @kpss/curriculum}'s generated {@code
 * CANONICAL_SUBJECTS} / {@code CANONICAL_TOPICS} come from (Node side:
 * {@code npm run curriculum:generate}). This is a local file read, NEVER a provider / database
 * connection.
 *
 * <p>{@code legacySubjectId} / {@code legacyTopicId} are reported {@code null} for every entry —
 * see {@link LegacyCurriculumSource}'s type-level doc for why that is the honest answer here,
 * not a defect.
 */
public final class CanonicalJsonCurriculumSource implements LegacyCurriculumSource {

  static final String RESOURCE_PATH = "/curriculum/KPSS_OS_topics_v1_0.json";

  /** Matches {@code @kpss/curriculum}'s {@code CURRICULUM_VERSION} (packages/curriculum). */
  public static final String CURRICULUM_VERSION_MARKER = "1.0";

  private final ObjectMapper objectMapper;

  public CanonicalJsonCurriculumSource(ObjectMapper objectMapper) {
    this.objectMapper = objectMapper;
  }

  @Override
  public LegacyCurriculumTree load() {
    JsonNode root = readResource();

    Map<String, List<LegacyTopic>> topicsBySubjectKey = new LinkedHashMap<>();
    for (JsonNode topicNode : root.path("topics")) {
      String subjectKey = topicNode.path("subject").asText(null);
      if (subjectKey == null) {
        throw new IllegalStateException("canonical curriculum topic entry missing 'subject'");
      }
      topicsBySubjectKey
          .computeIfAbsent(subjectKey, ignored -> new ArrayList<>())
          .add(
              new LegacyTopic(
                  requireText(topicNode, "key"),
                  null, // honestly unknown — see LegacyCurriculumSource javadoc
                  requireText(topicNode, "name"),
                  topicNode.path("sort_order").asInt()));
    }

    List<LegacySubject> subjects = new ArrayList<>();
    for (JsonNode subjectNode : root.path("subjects")) {
      String key = requireText(subjectNode, "key");
      subjects.add(
          new LegacySubject(
              key,
              null, // honestly unknown — see LegacyCurriculumSource javadoc
              requireText(subjectNode, "name"),
              subjectNode.path("sort_order").asInt(),
              topicsBySubjectKey.getOrDefault(key, List.of())));
    }

    return new LegacyCurriculumTree(CURRICULUM_VERSION_MARKER, subjects);
  }

  private JsonNode readResource() {
    try (InputStream in = CanonicalJsonCurriculumSource.class.getResourceAsStream(RESOURCE_PATH)) {
      if (in == null) {
        throw new IllegalStateException("canonical curriculum resource not found: " + RESOURCE_PATH);
      }
      return objectMapper.readTree(in);
    } catch (IOException e) {
      throw new IllegalStateException("cannot read canonical curriculum resource: " + RESOURCE_PATH, e);
    }
  }

  private static String requireText(JsonNode node, String field) {
    String value = node.path(field).asText(null);
    if (value == null || value.isBlank()) {
      throw new IllegalStateException("canonical curriculum entry missing required field '" + field + "'");
    }
    return value;
  }
}
