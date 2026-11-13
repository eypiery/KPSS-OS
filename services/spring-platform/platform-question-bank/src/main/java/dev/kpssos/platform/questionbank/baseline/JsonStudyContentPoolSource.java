package dev.kpssos.platform.questionbank.baseline;

import com.fasterxml.jackson.core.StreamReadFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * File adapter of {@link StudyContentPoolSource}: reads a checked-in {@value StudyContentPool#FORMAT} export ({@code
 * scripts/qb/export-study-content-pool.ts}) from the classpath.
 *
 * <ul>
 *   <li>{@link #current()} — the pool the pointer {@value #POINTER_RESOURCE} names (the exporter rewrites it with every
 *       export; older revision files stay in place, so a re-import at a new revision only appends);
 *   <li>{@link #classpath(String)} — one named file, e.g. {@code baseline/study-content-pool.rev-c46701e1.json}.
 * </ul>
 *
 * <p>Strict reader (fail closed, {@link StudyContentPoolFormatException}): every object is CLOSED (exactly the exporter's
 * members, duplicate members rejected), {@code totalQuestions} equals the item count, the declared per-subject counts
 * equal the items (all five subjects present), and the revision inside the file equals the one in its file name.
 */
public final class JsonStudyContentPoolSource implements StudyContentPoolSource {

  public static final String RESOURCE_DIRECTORY = "baseline/";
  public static final String POINTER_RESOURCE = RESOURCE_DIRECTORY + "study-content-pool.current";
  private static final Pattern FILE_NAME = Pattern.compile("^study-content-pool\\.([A-Za-z0-9._-]{1,48})\\.json$");

  private static final Set<String> TOP_LEVEL =
      Set.of("contentVersion", "format", "items", "nonPoolChallenges", "revision", "source", "subjects", "totalQuestions", "totalTopics");
  private static final Set<String> ITEM =
      Set.of("correct", "distractors", "explanation", "legacyId", "prompt", "shape", "subject", "topicSlug");
  private static final Set<String> EXPLANATION = Set.of("kind", "text");
  private static final Set<String> NON_POOL = Set.of("legacyId", "reason", "subject", "topicSlug");

  private static final ObjectMapper STRICT = JsonMapper.builder().enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION).build();

  private final String resourceName;
  private final ClassLoader classLoader;

  private JsonStudyContentPoolSource(String resourceName, ClassLoader classLoader) {
    this.resourceName = Objects.requireNonNull(resourceName, "resourceName");
    this.classLoader = Objects.requireNonNull(classLoader, "classLoader");
  }

  /** The pool named by {@value #POINTER_RESOURCE}. */
  public static JsonStudyContentPoolSource current() {
    ClassLoader loader = defaultLoader();
    String pointer;
    try (InputStream in = loader.getResourceAsStream(POINTER_RESOURCE)) {
      if (in == null) throw new StudyContentPoolFormatException("no " + POINTER_RESOURCE + " on the classpath");
      pointer = new String(in.readAllBytes(), StandardCharsets.UTF_8).strip();
    } catch (IOException e) {
      throw new StudyContentPoolFormatException("cannot read " + POINTER_RESOURCE, e);
    }
    if (!FILE_NAME.matcher(pointer).matches()) {
      throw new StudyContentPoolFormatException(POINTER_RESOURCE + " does not name a study-content-pool.<revision>.json file");
    }
    return new JsonStudyContentPoolSource(RESOURCE_DIRECTORY + pointer, loader);
  }

  /** One named classpath resource ({@code .../study-content-pool.<revision>.json}). */
  public static JsonStudyContentPoolSource classpath(String resourceName) {
    return new JsonStudyContentPoolSource(resourceName, defaultLoader());
  }

  public String resourceName() {
    return resourceName;
  }

  @Override
  public StudyContentPool load() {
    try (InputStream in = classLoader.getResourceAsStream(resourceName)) {
      if (in == null) throw new StudyContentPoolFormatException("no pool resource " + resourceName + " on the classpath");
      StudyContentPool pool = parse(in);
      String fileName = resourceName.substring(resourceName.lastIndexOf('/') + 1);
      Matcher m = FILE_NAME.matcher(fileName);
      if (!m.matches() || !m.group(1).equals(pool.revision())) {
        throw new StudyContentPoolFormatException("the pool file name does not carry the revision inside it");
      }
      return pool;
    } catch (IOException e) {
      throw new StudyContentPoolFormatException("cannot read pool resource " + resourceName, e);
    }
  }

  /** Parses one export document (strict; see the class comment). */
  public static StudyContentPool parse(InputStream in) {
    JsonNode root;
    try {
      root = STRICT.readTree(in);
    } catch (IOException e) {
      throw new StudyContentPoolFormatException("the pool is not well-formed JSON (or repeats a member)", e);
    }
    closed(root, TOP_LEVEL, "the pool document");
    JsonNode items = array(root, "items");
    List<StudyContentPool.Item> parsed = new ArrayList<>();
    for (JsonNode item : items) {
      closed(item, ITEM, "a pool item");
      JsonNode explanation = item.get("explanation");
      closed(explanation, EXPLANATION, "an item explanation");
      List<String> distractors = new ArrayList<>();
      for (JsonNode d : array(item, "distractors")) {
        if (!d.isTextual()) throw new StudyContentPoolFormatException("a distractor is not a string");
        distractors.add(d.asText());
      }
      parsed.add(
          new StudyContentPool.Item(
              text(item, "legacyId"),
              subject(text(item, "subject")),
              text(item, "topicSlug"),
              text(item, "prompt"),
              text(item, "correct"),
              distractors,
              text(item, "shape"),
              text(explanation, "kind"),
              text(explanation, "text")));
    }
    List<StudyContentPool.NonPoolChallenge> nonPool = new ArrayList<>();
    for (JsonNode c : array(root, "nonPoolChallenges")) {
      closed(c, NON_POOL, "a non-pool challenge");
      nonPool.add(new StudyContentPool.NonPoolChallenge(text(c, "legacyId"), subject(text(c, "subject")), text(c, "topicSlug"), text(c, "reason")));
    }
    if (integer(root, "totalQuestions") != parsed.size()) {
      throw new StudyContentPoolFormatException("totalQuestions does not equal the item count");
    }
    JsonNode subjects = root.get("subjects");
    Set<String> wires = new TreeSet<>();
    for (QuestionSubject s : QuestionSubject.values()) wires.add(s.wire());
    closed(subjects, wires, "the subject counts");
    Map<QuestionSubject, Integer> counts = new EnumMap<>(QuestionSubject.class);
    for (QuestionSubject s : QuestionSubject.values()) counts.put(s, integer(subjects, s.wire()));
    return new StudyContentPool(
        text(root, "format"),
        text(root, "source"),
        text(root, "contentVersion"),
        text(root, "revision"),
        integer(root, "totalTopics"),
        counts,
        parsed,
        nonPool);
  }

  private static void closed(JsonNode node, Set<String> members, String what) {
    if (node == null || !node.isObject()) throw new StudyContentPoolFormatException(what + " is not an object");
    Set<String> present = new TreeSet<>();
    Iterator<String> names = node.fieldNames();
    names.forEachRemaining(present::add);
    if (!present.equals(new TreeSet<>(members))) {
      throw new StudyContentPoolFormatException(what + " must have exactly the members " + new TreeSet<>(members));
    }
  }

  private static JsonNode array(JsonNode node, String field) {
    JsonNode v = node.get(field);
    if (v == null || !v.isArray()) throw new StudyContentPoolFormatException(field + " is not an array");
    return v;
  }

  private static String text(JsonNode node, String field) {
    JsonNode v = node.get(field);
    if (v == null || !v.isTextual()) throw new StudyContentPoolFormatException(field + " is not a string");
    return v.asText();
  }

  private static int integer(JsonNode node, String field) {
    JsonNode v = node.get(field);
    if (v == null || !v.isIntegralNumber() || !v.canConvertToInt() || v.asInt() < 0) {
      throw new StudyContentPoolFormatException(field + " is not a non-negative integer");
    }
    return v.asInt();
  }

  private static QuestionSubject subject(String wire) {
    try {
      return QuestionSubject.fromWire(wire);
    } catch (IllegalArgumentException e) {
      throw new StudyContentPoolFormatException("unknown subject in the pool", e);
    }
  }

  private static ClassLoader defaultLoader() {
    ClassLoader context = Thread.currentThread().getContextClassLoader();
    return context != null ? context : JsonStudyContentPoolSource.class.getClassLoader();
  }

  @Override
  public String toString() {
    return "JsonStudyContentPoolSource[" + resourceName + "]";
  }
}
