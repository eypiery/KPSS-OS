package dev.kpssos.platform.learning.domain.mapping;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.learning.domain.mapping.SyntheticMappingFixture.Concept;
import dev.kpssos.platform.learning.domain.mapping.SyntheticMappingFixture.Topic;
import dev.kpssos.platform.learning.domain.mapping.SyntheticMappingFixture.TopicKey;
import dev.kpssos.platform.learning.domain.mapping.SyntheticMappingFixture.Variant;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * W7-D2 — the two T9 synthetic sealed-mapping fixtures (WAVE7_EXECUTION_BRIEF §2 T9, §4 W7-D2 {@code
 * SyntheticMappingFixtureTest}): both parse under the closed schema; {@code topics} are exactly the 104 bundled pairs,
 * sorted; every concept is published, unredirected and within V016's subject enum; (a) is all-mapped with 1:1, 1:N and
 * N:1 patterns and all 6 {@code guncel} topics mapped; the fan-in is the exact inverse of {@code topics[].conceptIds};
 * (b) = (a) with ≥ 3 topics switched to {@code needs_concept}.
 */
class SyntheticMappingFixtureTest {

  private static final ObjectMapper JSON = new ObjectMapper();

  static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    for (Path p = dir; p != null; p = p.getParent()) {
      if (Files.isDirectory(p.resolve("contracts/conformance")) && Files.isDirectory(p.resolve("services/spring-platform"))) {
        return p;
      }
    }
    throw new IllegalStateException("could not locate the repository root from " + dir);
  }

  /** The 104 (subject, key) pairs of the bundled curriculum file, read by repo-relative path, sorted. */
  static List<TopicKey> bundledTopics() throws IOException {
    JsonNode bundled = JSON.readTree(Files.readString(repoRoot().resolve(
        "services/spring-platform/platform-curriculum/src/main/resources/curriculum/KPSS_OS_topics_v1_0.json")));
    List<TopicKey> keys = new ArrayList<>();
    for (JsonNode t : bundled.get("topics")) keys.add(new TopicKey(t.get("subject").asText(), t.get("key").asText()));
    keys.sort(Comparator.naturalOrder());
    return keys;
  }

  /** The {@code concept_subject_enum_check} values of V016, read by repo-relative path. */
  static Set<String> v016Subjects() throws IOException {
    Path dir = repoRoot().resolve("services/spring-platform/platform-foundation/src/main/resources/db/migration");
    Path v016;
    try (var files = Files.list(dir)) {
      v016 = files.filter(p -> p.getFileName().toString().startsWith("V016__")).findFirst().orElseThrow();
    }
    Matcher m = Pattern.compile("concept_subject_enum_check\\s+CHECK \\(subject IN \\(([^)]*)\\)\\)").matcher(Files.readString(v016));
    assertThat(m.find()).as("V016 concept_subject_enum_check found").isTrue();
    Set<String> subjects = new HashSet<>();
    for (String s : m.group(1).split(",")) subjects.add(s.trim().replace("'", ""));
    return subjects;
  }

  @Test
  void both_files_parse_under_the_t9_schema_and_list_the_104_bundled_pairs_sorted() throws IOException {
    List<TopicKey> bundled = bundledTopics();
    assertThat(bundled).hasSize(104);
    for (Variant v : Variant.values()) {
      SyntheticMappingFixture f = SyntheticMappingFixture.load(v);
      assertThat(f.catalogLabel()).isEqualTo("w7-synthetic-fixture");
      assertThat(f.curriculumVersion()).isEqualTo("1.0");
      assertThat(f.document().fixtureVersion()).isEqualTo(1);
      assertThat(f.topics().stream().map(Topic::key).toList()).as(v + " topics").containsExactlyElementsOf(bundled);
    }
  }

  @Test
  void every_concept_is_published_unredirected_referenced_and_within_the_v016_subject_enum() throws IOException {
    Set<String> subjects = v016Subjects();
    assertThat(subjects).containsExactlyInAnyOrder("matematik", "tarih", "cografya", "vatandaslik", "turkce");
    for (Variant v : Variant.values()) {
      SyntheticMappingFixture f = SyntheticMappingFixture.load(v);
      Set<UUID> ids = new HashSet<>();
      for (Concept c : f.concepts()) {
        assertThat(ids.add(c.conceptId())).isTrue();
        assertThat(c.lifecycleStatus()).isEqualTo("published");
        assertThat(c.redirectToConceptId()).isNull();
        assertThat(subjects).contains(c.keSubject());
      }
      for (Topic t : f.topics()) assertThat(ids).containsAll(t.conceptIds());
      // every concept the file lists is referenced by at least one mapped topic (so every fan-in is non-empty)
      assertThat(f.conceptFanIn().keySet()).containsExactlyInAnyOrderElementsOf(ids);
    }
  }

  @Test
  void ready_has_no_needs_concept_has_1_1_1_n_and_n_1_patterns_and_maps_all_six_guncel_topics() {
    SyntheticMappingFixture a = SyntheticMappingFixture.load(Variant.READY);
    assertThat(a.needsConceptTopics()).isEmpty();
    assertThat(a.topics()).allSatisfy(t -> assertThat(t.disposition()).isEqualTo("mapped"));

    boolean oneToOne = false, oneToN = false, nToOne = false;
    for (Topic t : a.topics()) {
      if (t.conceptIds().size() > 1) oneToN = true;
      if (t.conceptIds().size() == 1) {
        int fan = a.conceptFanIn().get(t.conceptIds().get(0)).size();
        if (fan == 1) oneToOne = true;
        if (fan > 1) nToOne = true;
      }
    }
    assertThat(oneToOne).as("a 1:1 topic").isTrue();
    assertThat(oneToN).as("a 1:N topic").isTrue();
    assertThat(nToOne).as("an N:1 concept").isTrue();

    List<Topic> guncel = a.topics().stream().filter(t -> t.subjectKey().equals("guncel")).toList();
    assertThat(guncel).hasSize(6).allSatisfy(t -> assertThat(t.conceptIds()).isNotEmpty());
    Map<UUID, Concept> byId = new HashMap<>();
    a.concepts().forEach(c -> byId.put(c.conceptId(), c));
    for (Topic t : guncel) {
      for (UUID c : t.conceptIds()) assertThat(byId.get(c).keSubject()).as("guncel substitution").isNotEqualTo("guncel");
    }
  }

  @Test
  void the_fan_in_is_the_exact_inverse_of_topics_concept_ids() {
    for (Variant v : Variant.values()) {
      SyntheticMappingFixture f = SyntheticMappingFixture.load(v);
      Map<UUID, Set<TopicKey>> inverse = new HashMap<>();
      for (Topic t : f.topics()) {
        for (UUID c : t.conceptIds()) inverse.computeIfAbsent(c, k -> new HashSet<>()).add(t.key());
      }
      assertThat(f.conceptFanIn().keySet()).containsExactlyInAnyOrderElementsOf(inverse.keySet());
      f.conceptFanIn().forEach((c, keys) -> {
        assertThat(keys).as("fan-in of " + c).isNotEmpty().isSorted().doesNotHaveDuplicates();
        assertThat(Set.copyOf(keys)).isEqualTo(inverse.get(c));
      });
      for (Topic t : f.topics()) {
        if (!t.isMapped()) continue;
        for (UUID c : t.conceptIds()) assertThat(f.conceptFanIn().get(c)).contains(t.key());
      }
      List<String> conceptOrder = f.conceptFanIn().keySet().stream().map(UUID::toString).toList();
      assertThat(conceptOrder).isSorted();
    }
  }

  @Test
  void not_ready_is_ready_with_at_least_three_topics_switched_to_needs_concept() {
    SyntheticMappingFixture a = SyntheticMappingFixture.load(Variant.READY);
    SyntheticMappingFixture b = SyntheticMappingFixture.load(Variant.NOT_READY);
    assertThat(b.concepts()).isEqualTo(a.concepts());
    assertThat(b.mappingId()).isNotEqualTo(a.mappingId());
    assertThat(b.needsConceptTopics()).hasSizeGreaterThanOrEqualTo(3);
    for (int i = 0; i < a.topics().size(); i++) {
      Topic ta = a.topics().get(i);
      Topic tb = b.topics().get(i);
      assertThat(tb.key()).isEqualTo(ta.key());
      if (tb.isMapped()) {
        assertThat(tb).isEqualTo(ta);
      } else {
        assertThat(tb.disposition()).isEqualTo("needs_concept");
        assertThat(tb.conceptIds()).isEmpty();
      }
    }
  }

  @Test
  void the_domain_views_agree_with_the_file() {
    SyntheticMappingFixture a = SyntheticMappingFixture.load(Variant.READY);
    SyntheticMappingFixture b = SyntheticMappingFixture.load(Variant.NOT_READY);
    assertThat(a.topicResolutions()).hasSize(104).allSatisfy((k, r) -> assertThat(r.isMapped()).isTrue());
    assertThat(b.topicResolutions().values().stream().filter(r -> r.outcome() == TopicResolutionOutcome.NEEDS_CONCEPT))
        .hasSize(b.needsConceptTopics().size());
    MappingShape shape = a.mappingShape();
    assertThat(shape.fanIn()).hasSize(a.conceptFanIn().size());
    assertThat(MappingShape.fromResolutions(a.topicResolutions()).fanIn()).isEqualTo(shape.fanIn());
  }

  @Test
  void unknown_missing_or_misshapen_content_is_rejected() throws IOException {
    String ready;
    try (InputStream in = SyntheticMappingFixture.class.getResourceAsStream(Variant.READY.classpathResource())) {
      ready = new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
    }
    assertThat(SyntheticMappingFixture.parse(ready).topics()).hasSize(104);

    ObjectNode extraTop = (ObjectNode) JSON.readTree(ready);
    extraTop.put("note", "x");
    assertThatThrownBy(() -> SyntheticMappingFixture.parse(extraTop.toString())).hasMessageContaining("note");

    ObjectNode extraConcept = (ObjectNode) JSON.readTree(ready);
    ((ObjectNode) extraConcept.get("concepts").get(0)).put("aliases", "x");
    assertThatThrownBy(() -> SyntheticMappingFixture.parse(extraConcept.toString())).hasMessageContaining("aliases");

    ObjectNode extraTopic = (ObjectNode) JSON.readTree(ready);
    ((ObjectNode) extraTopic.get("topics").get(0)).put("curriculumTopicId", UUID.randomUUID().toString());
    assertThatThrownBy(() -> SyntheticMappingFixture.parse(extraTopic.toString())).hasMessageContaining("curriculumTopicId");

    ObjectNode missing = (ObjectNode) JSON.readTree(ready);
    ((ObjectNode) missing.get("concepts").get(0)).remove("redirectToConceptId");
    assertThatThrownBy(() -> SyntheticMappingFixture.parse(missing.toString())).hasMessageContaining("redirectToConceptId");

    ObjectNode redirected = (ObjectNode) JSON.readTree(ready);
    ((ObjectNode) redirected.get("concepts").get(0)).put("redirectToConceptId", UUID.randomUUID().toString());
    assertThatThrownBy(() -> SyntheticMappingFixture.parse(redirected.toString())).hasMessageContaining("redirected");

    ObjectNode unsorted = (ObjectNode) JSON.readTree(ready);
    ArrayNode topics = (ArrayNode) unsorted.get("topics");
    JsonNode first = topics.remove(0);
    topics.add(first);
    assertThatThrownBy(() -> SyntheticMappingFixture.parse(unsorted.toString())).hasMessageContaining("sorted");

    ObjectNode needsWithConcepts = (ObjectNode) JSON.readTree(ready);
    ((ObjectNode) needsWithConcepts.get("topics").get(0)).put("disposition", "needs_concept");
    assertThatThrownBy(() -> SyntheticMappingFixture.parse(needsWithConcepts.toString())).hasMessageContaining("empty iff needs_concept");

    ObjectNode label = (ObjectNode) JSON.readTree(ready);
    label.put("catalogLabel", "spring-ke-shadow");
    assertThatThrownBy(() -> SyntheticMappingFixture.parse(label.toString())).hasMessageContaining("catalogLabel");
  }
}
