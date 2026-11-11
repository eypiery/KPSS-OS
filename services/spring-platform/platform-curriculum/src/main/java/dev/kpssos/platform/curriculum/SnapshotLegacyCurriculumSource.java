package dev.kpssos.platform.curriculum;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * A {@link LegacyCurriculumSource} over a LOCAL Core curriculum snapshot export (Wave 3 gap S4) —
 * the file the Node {@code scripts/export-curriculum-snapshot.ts} writes from a LOCAL / disposable
 * Core database. Unlike {@link CanonicalJsonCurriculumSource} it carries the real (local) Core
 * {@code subjects.id} / {@code topics.id}, so the {@code legacy_topic_id -> curriculum_topic_id}
 * map can be built and reconciled node-for-node against the actual Core tree. A provider
 * database snapshot is an EXTERNAL gate; this reader never connects to any database.
 *
 * <h2>Snapshot format {@value #FORMAT} (written by the Node exporter)</h2>
 *
 * <pre>
 * {
 *   "format": "kpss-core-curriculum-snapshot/v1",
 *   "curriculumVersionMarker": "1.0",
 *   "source": "core-local",
 *   "subjects": [
 *     { "legacySubjectId": "&lt;uuid&gt;", "key": "turkce" | null, "name": "...", "category": "gy",
 *       "examQuestionCount": 30, "sortOrder": 1,
 *       "topics": [ { "legacyTopicId": "&lt;uuid&gt;", "key": "sozcukte-anlam" | null, "name": "...", "sortOrder": 1 } ] }
 *   ],
 *   "unresolved": { "subjects": [ "&lt;name&gt;" ], "topics": [ { "subject": "&lt;name&gt;", "name": "&lt;name&gt;" } ] }
 * }
 * </pre>
 *
 * A Core row whose canonical key the exporter could not resolve by exact name carries
 * {@code key: null}. Such a row is NEVER guessed into the tree: it is kept out of {@link #load()}
 * and reported by {@link #unresolvedNodes()} (and by {@link CurriculumReconciler#reconcileSnapshot}
 * as a mismatch), so an unmapped Core node can never silently vanish from reconciliation.
 *
 * Fail closed on anything else: an unknown format, a missing or mistyped field, a malformed UUID,
 * a duplicate subject id / key, a duplicate topic id or a duplicate topic key within a subject, or
 * an {@code unresolved} block that disagrees with the {@code null} keys. Unknown extra keys are
 * tolerated (tolerant reader). {@code category} / {@code examQuestionCount} are validated but are
 * not part of the curriculum tree: §M13.1 assigns them to Exam Catalog (see {@link #subjectExamFacts()}).
 */
public final class SnapshotLegacyCurriculumSource implements LegacyCurriculumSource {

  public static final String FORMAT = "kpss-core-curriculum-snapshot/v1";

  private static final Pattern UUID_PATTERN =
      Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");

  /** The exam-scoped facts the snapshot carries per subject (owned by Exam Catalog, §M13.1). */
  public record SubjectExamFacts(String key, String category, int examQuestionCount, int sortOrder) {}

  /** A snapshot that violates the reading contract. The message never echoes snapshot content. */
  public static final class SnapshotFormatException extends RuntimeException {
    public SnapshotFormatException(String message) {
      super(message);
    }
  }

  private final Supplier<InputStream> input;
  private final ObjectMapper objectMapper;
  private List<SubjectExamFacts> lastExamFacts = List.of();
  private List<String> lastUnresolved = List.of();

  public SnapshotLegacyCurriculumSource(Supplier<InputStream> input, ObjectMapper objectMapper) {
    this.input = Objects.requireNonNull(input);
    this.objectMapper = Objects.requireNonNull(objectMapper);
  }

  public static SnapshotLegacyCurriculumSource fromFile(Path snapshot, ObjectMapper objectMapper) {
    Objects.requireNonNull(snapshot);
    return new SnapshotLegacyCurriculumSource(
        () -> {
          try {
            return Files.newInputStream(snapshot);
          } catch (IOException e) {
            throw new SnapshotFormatException("the curriculum snapshot file cannot be read");
          }
        },
        objectMapper);
  }

  @Override
  public LegacyCurriculumTree load() {
    JsonNode root;
    try (InputStream in = input.get()) {
      root = objectMapper.readTree(in);
    } catch (IOException e) {
      throw new SnapshotFormatException("the curriculum snapshot is not valid JSON");
    }
    if (root == null || !root.isObject()) throw new SnapshotFormatException("the curriculum snapshot must be a JSON object");
    if (!FORMAT.equals(text(root, "format"))) throw new SnapshotFormatException("unknown curriculum snapshot format");
    String marker = text(root, "curriculumVersionMarker");

    JsonNode subjectsNode = root.get("subjects");
    if (subjectsNode == null || !subjectsNode.isArray() || subjectsNode.isEmpty()) {
      throw new SnapshotFormatException("the curriculum snapshot has no subjects");
    }
    Set<UUID> subjectIds = new HashSet<>();
    Set<String> subjectKeys = new HashSet<>();
    Set<UUID> topicIds = new HashSet<>();
    List<LegacySubject> subjects = new ArrayList<>();
    List<SubjectExamFacts> examFacts = new ArrayList<>();
    List<String> unresolved = new ArrayList<>();
    int unresolvedSubjects = 0;
    int unresolvedTopics = 0;
    for (Iterator<JsonNode> it = subjectsNode.elements(); it.hasNext(); ) {
      JsonNode s = it.next();
      if (!s.isObject()) throw new SnapshotFormatException("a snapshot subject must be an object");
      UUID subjectId = uuid(s, "legacySubjectId");
      String key = nullableText(s, "key");
      String name = text(s, "name");
      if (!subjectIds.add(subjectId)) throw new SnapshotFormatException("duplicate subject id in the snapshot");
      if (key != null && !subjectKeys.add(key)) throw new SnapshotFormatException("duplicate subject key in the snapshot");
      int sortOrder = integer(s, "sortOrder");
      String category = text(s, "category");
      int questions = positive(s, "examQuestionCount");

      JsonNode topicsNode = s.get("topics");
      if (topicsNode == null || !topicsNode.isArray()) throw new SnapshotFormatException("a snapshot subject needs a topics array");
      Set<String> topicKeys = new HashSet<>();
      List<LegacyTopic> topics = new ArrayList<>();
      for (Iterator<JsonNode> tt = topicsNode.elements(); tt.hasNext(); ) {
        JsonNode t = tt.next();
        if (!t.isObject()) throw new SnapshotFormatException("a snapshot topic must be an object");
        UUID topicId = uuid(t, "legacyTopicId");
        String topicKey = nullableText(t, "key");
        String topicName = text(t, "name");
        int topicOrder = integer(t, "sortOrder");
        if (!topicIds.add(topicId)) throw new SnapshotFormatException("duplicate topic id in the snapshot");
        if (topicKey == null) {
          unresolvedTopics++;
          unresolved.add("legacy topic '" + name + "/" + topicName + "' has no canonical key");
          continue;
        }
        if (key == null) {
          throw new SnapshotFormatException("a resolved topic cannot belong to an unresolved subject");
        }
        if (!topicKeys.add(topicKey)) throw new SnapshotFormatException("duplicate topic key within a snapshot subject");
        topics.add(new LegacyTopic(topicKey, topicId, topicName, topicOrder));
      }
      if (key == null) {
        unresolvedSubjects++;
        unresolved.add("legacy subject '" + name + "' has no canonical key");
        continue;
      }
      examFacts.add(new SubjectExamFacts(key, category, questions, sortOrder));
      try {
        subjects.add(new LegacySubject(key, subjectId, name, sortOrder, topics));
      } catch (IllegalArgumentException invalid) {
        throw new SnapshotFormatException("a snapshot subject violates the curriculum tree invariants");
      }
    }
    requireConsistentUnresolvedBlock(root, unresolvedSubjects, unresolvedTopics);
    if (subjects.isEmpty()) throw new SnapshotFormatException("the curriculum snapshot has no resolvable subject");
    this.lastExamFacts = List.copyOf(examFacts);
    this.lastUnresolved = List.copyOf(unresolved);
    return new LegacyCurriculumTree(marker, subjects);
  }

  /** The Core rows the exporter could not resolve to a canonical key, as safe descriptions (most recent load). */
  public List<String> unresolvedNodes() {
    return lastUnresolved;
  }

  private static void requireConsistentUnresolvedBlock(JsonNode root, int subjects, int topics) {
    JsonNode block = root.get("unresolved");
    if (block == null || block.isNull()) {
      if (subjects + topics > 0) throw new SnapshotFormatException("unresolved rows exist but the snapshot does not declare them");
      return;
    }
    JsonNode declaredSubjects = block.get("subjects");
    JsonNode declaredTopics = block.get("topics");
    if (declaredSubjects == null || !declaredSubjects.isArray() || declaredTopics == null || !declaredTopics.isArray()) {
      throw new SnapshotFormatException("the snapshot unresolved block is malformed");
    }
    if (declaredSubjects.size() != subjects || declaredTopics.size() != topics) {
      throw new SnapshotFormatException("the snapshot unresolved block disagrees with its null keys");
    }
  }

  /** The exam-scoped facts of the most recently loaded snapshot, in snapshot order. */
  public List<SubjectExamFacts> subjectExamFacts() {
    return lastExamFacts;
  }

  private static String text(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value == null || !value.isTextual() || value.asText().isBlank()) {
      throw new SnapshotFormatException("curriculum snapshot field '" + field + "' must be a non-blank string");
    }
    return value.asText();
  }

  private static String nullableText(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value == null) throw new SnapshotFormatException("curriculum snapshot field '" + field + "' is required (it may be null)");
    if (value.isNull()) return null;
    if (!value.isTextual() || value.asText().isBlank()) {
      throw new SnapshotFormatException("curriculum snapshot field '" + field + "' must be a non-blank string or null");
    }
    return value.asText();
  }

  private static int integer(JsonNode node, String field) {
    JsonNode value = node.get(field);
    if (value == null || !value.isIntegralNumber() || !value.canConvertToInt() || value.asInt() < 0) {
      throw new SnapshotFormatException("curriculum snapshot field '" + field + "' must be a non-negative integer");
    }
    return value.asInt();
  }

  private static int positive(JsonNode node, String field) {
    int value = integer(node, field);
    if (value < 1) throw new SnapshotFormatException("curriculum snapshot field '" + field + "' must be positive");
    return value;
  }

  private static UUID uuid(JsonNode node, String field) {
    String value = text(node, field);
    if (!UUID_PATTERN.matcher(value).matches()) {
      throw new SnapshotFormatException("curriculum snapshot field '" + field + "' must be a UUID");
    }
    return UUID.fromString(value);
  }
}
