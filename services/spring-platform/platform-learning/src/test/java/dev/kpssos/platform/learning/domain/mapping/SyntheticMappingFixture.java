package dev.kpssos.platform.learning.domain.mapping;

import com.fasterxml.jackson.core.StreamReadFeature;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.UUID;

/**
 * W7-D2 — test-scoped reader of the two T9 synthetic sealed-mapping fixtures (WAVE7_EXECUTION_BRIEF §2 T9), loaded from
 * the test classpath at {@code /w7d2/synthetic-mapping/<ready|not-ready>/mapping.json}. Plain Jackson, strict: unknown
 * properties, missing properties and trailing tokens are rejected, and the T9 schema rules are re-checked on load
 * (fail closed). <b>Not the KPSS mapping.</b>
 *
 * <p>Besides the raw lists it exposes each concept's fan-in — the sorted {@code (subjectKey, topicKey)} list of its
 * {@code mapped} topics — which is what a fake {@code ConceptResolutionPort.conceptFanIn} answers (after mapping each
 * topic to its {@code curriculumTopicId} by the caller's derivation), and the domain views the SR merge and the re-key
 * planner read ({@link #topicResolutions()}, {@link #mappingShape()}).
 */
public final class SyntheticMappingFixture {

  public static final String CATALOG_LABEL = "w7-synthetic-fixture";
  public static final String CURRICULUM_VERSION = "1.0";
  public static final int FIXTURE_VERSION = 1;
  public static final String DISPOSITION_MAPPED = "mapped";
  public static final String DISPOSITION_NEEDS_CONCEPT = "needs_concept";

  public enum Variant {
    READY("ready"),
    NOT_READY("not-ready");

    private final String directory;

    Variant(String directory) {
      this.directory = directory;
    }

    public String classpathResource() {
      return "/w7d2/synthetic-mapping/" + directory + "/mapping.json";
    }
  }

  /** The fixture file, exactly as stored. */
  public record Document(
      int fixtureVersion,
      String catalogLabel,
      UUID mappingId,
      String curriculumVersion,
      List<Concept> concepts,
      List<Topic> topics) {}

  public record Concept(
      UUID conceptId, String keSubject, String name, String lifecycleStatus, UUID redirectToConceptId) {}

  public record Topic(String subjectKey, String topicKey, String disposition, List<UUID> conceptIds) {
    public TopicKey key() {
      return new TopicKey(subjectKey, topicKey);
    }

    public boolean isMapped() {
      return DISPOSITION_MAPPED.equals(disposition);
    }
  }

  /** A {@code (subjectKey, topicKey)} pair, ordered by subject then topic key. */
  public record TopicKey(String subjectKey, String topicKey) implements Comparable<TopicKey> {
    private static final Comparator<TopicKey> ORDER =
        Comparator.comparing(TopicKey::subjectKey).thenComparing(TopicKey::topicKey);

    @Override
    public int compareTo(TopicKey other) {
      return ORDER.compare(this, other);
    }
  }

  static final ObjectMapper STRICT =
      JsonMapper.builder()
          .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
          .enable(DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES)
          .enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
          .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
          .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
          .build();

  private final Variant variant;
  private final Document document;
  private final Map<TopicKey, Topic> topicsByKey;
  private final SortedMap<UUID, List<TopicKey>> conceptFanIn;

  private SyntheticMappingFixture(Variant variant, Document document) {
    this.variant = variant;
    this.document = document;
    Map<TopicKey, Topic> byKey = new LinkedHashMap<>();
    SortedMap<UUID, List<TopicKey>> fanIn = new TreeMap<>(Comparator.comparing(UUID::toString));
    for (Topic t : document.topics()) {
      byKey.put(t.key(), t);
      for (UUID c : t.conceptIds()) fanIn.computeIfAbsent(c, k -> new ArrayList<>()).add(t.key());
    }
    fanIn.replaceAll((c, keys) -> {
      List<TopicKey> sorted = new ArrayList<>(keys);
      Collections.sort(sorted);
      return List.copyOf(sorted);
    });
    this.topicsByKey = Collections.unmodifiableMap(byKey);
    this.conceptFanIn = Collections.unmodifiableSortedMap(fanIn);
  }

  public static SyntheticMappingFixture load(Variant variant) {
    String resource = variant.classpathResource();
    try (InputStream in = SyntheticMappingFixture.class.getResourceAsStream(resource)) {
      if (in == null) throw new IllegalStateException("synthetic mapping fixture missing from the test classpath: " + resource);
      return new SyntheticMappingFixture(variant, validate(STRICT.readValue(in, Document.class)));
    } catch (IOException e) {
      throw new UncheckedIOException("cannot read " + resource, e);
    }
  }

  /** Parses a document with the same strict reader and schema checks (used by the negative tests). */
  public static Document parse(String json) throws IOException {
    return validate(STRICT.readValue(json, Document.class));
  }

  /** The T9 schema rules that JSON binding alone does not enforce. Throws {@link IllegalStateException}. */
  static Document validate(Document d) {
    check(d.fixtureVersion() == FIXTURE_VERSION, "fixtureVersion must be 1");
    check(CATALOG_LABEL.equals(d.catalogLabel()), "catalogLabel must be " + CATALOG_LABEL);
    check(d.mappingId() != null, "mappingId is required");
    check(CURRICULUM_VERSION.equals(d.curriculumVersion()), "curriculumVersion must be 1.0");
    check(d.concepts() != null && !d.concepts().isEmpty(), "concepts must be a non-empty list");
    check(d.topics() != null && !d.topics().isEmpty(), "topics must be a non-empty list");
    Set<UUID> conceptIds = new HashSet<>();
    for (Concept c : d.concepts()) {
      check(c.conceptId() != null && conceptIds.add(c.conceptId()), "concept ids must be present and unique");
      check(c.keSubject() != null && c.name() != null && !c.name().isBlank(), "concept keSubject / name required");
      check("published".equals(c.lifecycleStatus()), "every concept is published");
      check(c.redirectToConceptId() == null, "no concept is redirected");
    }
    TopicKey previous = null;
    for (Topic t : d.topics()) {
      check(t.subjectKey() != null && t.topicKey() != null && t.conceptIds() != null, "topic fields required");
      TopicKey key = t.key();
      check(previous == null || previous.compareTo(key) < 0, "topics must be sorted and unique: " + key);
      previous = key;
      boolean mapped = DISPOSITION_MAPPED.equals(t.disposition());
      check(mapped || DISPOSITION_NEEDS_CONCEPT.equals(t.disposition()), "unknown disposition " + t.disposition());
      check(mapped != t.conceptIds().isEmpty(), "conceptIds empty iff needs_concept: " + key);
      List<UUID> sorted = new ArrayList<>(t.conceptIds());
      sorted.sort(Comparator.comparing(UUID::toString));
      check(sorted.equals(t.conceptIds()) && new HashSet<>(sorted).size() == sorted.size(), "conceptIds sorted and unique: " + key);
      for (UUID c : t.conceptIds()) {
        check(conceptIds.contains(c), "topic " + key + " references unknown concept " + c);
      }
    }
    return new Document(
        d.fixtureVersion(), d.catalogLabel(), d.mappingId(), d.curriculumVersion(), List.copyOf(d.concepts()),
        d.topics().stream().map(t -> new Topic(t.subjectKey(), t.topicKey(), t.disposition(), List.copyOf(t.conceptIds()))).toList());
  }

  private static void check(boolean ok, String message) {
    if (!ok) throw new IllegalStateException("synthetic mapping fixture violates the T9 schema: " + message);
  }

  public Variant variant() {
    return variant;
  }

  public Document document() {
    return document;
  }

  public UUID mappingId() {
    return document.mappingId();
  }

  public String catalogLabel() {
    return document.catalogLabel();
  }

  public String curriculumVersion() {
    return document.curriculumVersion();
  }

  public List<Concept> concepts() {
    return document.concepts();
  }

  public List<Topic> topics() {
    return document.topics();
  }

  public Map<TopicKey, Topic> topicsByKey() {
    return topicsByKey;
  }

  /** Concept → the sorted {@code (subjectKey, topicKey)} list of its {@code mapped} topics (its whole fan-in). */
  public SortedMap<UUID, List<TopicKey>> conceptFanIn() {
    return conceptFanIn;
  }

  public List<Topic> needsConceptTopics() {
    return document.topics().stream().filter(t -> !t.isMapped()).toList();
  }

  /**
   * The domain view keyed by raw legacy topic key (bundled topic keys are globally unique, C12): {@code MAPPED} with the
   * topic's concepts, or {@code NEEDS_CONCEPT}.
   */
  public Map<String, TopicResolution> topicResolutions() {
    Map<String, TopicResolution> out = new HashMap<>();
    for (Topic t : document.topics()) {
      TopicResolution r = t.isMapped()
          ? TopicResolution.mapped(t.subjectKey(), t.conceptIds())
          : TopicResolution.unmapped(t.subjectKey(), TopicResolutionOutcome.NEEDS_CONCEPT);
      if (out.put(t.topicKey(), r) != null) throw new IllegalStateException("topic key not globally unique: " + t.topicKey());
    }
    return Map.copyOf(out);
  }

  /** The planner's mapping shape: resolutions by topic key, fan-in by topic key. */
  public MappingShape mappingShape() {
    Map<UUID, List<String>> fanIn = new HashMap<>();
    conceptFanIn.forEach((c, keys) -> fanIn.put(c, keys.stream().map(TopicKey::topicKey).toList()));
    return new MappingShape(topicResolutions(), fanIn);
  }

  @Override
  public String toString() {
    return "SyntheticMappingFixture[" + variant + ", " + Objects.toString(document.mappingId()) + "]";
  }
}
