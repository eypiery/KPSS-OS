package dev.kpssos.platform.learning.shadow;

import dev.kpssos.platform.learning.domain.mapping.SyntheticMappingFixture;
import dev.kpssos.platform.learning.port.ConceptFanIn;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.ConceptResolutionPort;
import dev.kpssos.platform.learning.port.ResolutionOutcome;
import dev.kpssos.platform.learning.port.TopicRefResolution;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * W7-F test fake of {@link ConceptResolutionPort} over W7-D2's T9 synthetic sealed-mapping fixtures (classpath, through
 * {@link SyntheticMappingFixture}): fixture (a) READY answers the fixture's resolutions keyed by raw topic key and, from
 * {@link #conceptFanIn}, {@code Available} with the fixture's WHOLE per-concept fan-in; fixture (b) answers {@code
 * NOT_READY} / {@code Unavailable(NOT_READY)}. Curriculum topic ids are derived deterministically from {@code
 * (curriculumVersion, subjectKey, topicKey)} — the same derivation for {@link #curriculumTopicId} and the fan-in.
 */
public final class SyntheticConceptResolution implements ConceptResolutionPort {

  /** The synthetic pinned curriculum version id of every test learner. */
  public static final UUID CURRICULUM_VERSION_ID = UUID.fromString("00000000-0000-4000-8000-00000007f001");

  public final SyntheticMappingFixture fixture;
  private final boolean ready;
  private final Map<String, SyntheticMappingFixture.Topic> byKey = new TreeMap<>();
  public final AtomicInteger fanInCalls = new AtomicInteger();

  private SyntheticConceptResolution(SyntheticMappingFixture.Variant variant) {
    this.fixture = SyntheticMappingFixture.load(variant);
    this.ready = variant == SyntheticMappingFixture.Variant.READY;
    for (SyntheticMappingFixture.Topic t : fixture.topics()) {
      byKey.put(t.topicKey(), t);
    }
  }

  public static SyntheticConceptResolution ready() {
    return new SyntheticConceptResolution(SyntheticMappingFixture.Variant.READY);
  }

  public static SyntheticConceptResolution notReady() {
    return new SyntheticConceptResolution(SyntheticMappingFixture.Variant.NOT_READY);
  }

  /** The derived curriculum topic id of a fixture topic. */
  public static UUID topicId(String subjectKey, String topicKey) {
    return UUID.nameUUIDFromBytes(("w7f|1.0|" + subjectKey + "|" + topicKey).getBytes(StandardCharsets.UTF_8));
  }

  public UUID topicIdOf(String topicKey) {
    SyntheticMappingFixture.Topic t = byKey.get(topicKey);
    return topicId(t.subjectKey(), t.topicKey());
  }

  public String subjectOf(String topicKey) {
    return byKey.get(topicKey).subjectKey();
  }

  public List<UUID> conceptsOf(String topicKey) {
    return byKey.get(topicKey).conceptIds();
  }

  /** The raw topic keys of a concept's fan-in. */
  public List<String> fanInKeys(UUID conceptId) {
    List<String> out = new ArrayList<>();
    for (SyntheticMappingFixture.TopicKey k : fixture.conceptFanIn().get(conceptId)) {
      out.add(k.topicKey());
    }
    return out;
  }

  /** A concept with at least {@code n} fan-in topics (N:1), each of which maps to exactly that one concept. */
  public UUID manyToOneConcept(int n) {
    for (Map.Entry<UUID, List<SyntheticMappingFixture.TopicKey>> e : fixture.conceptFanIn().entrySet()) {
      if (e.getValue().size() >= n && e.getValue().stream().allMatch(k -> byKey.get(k.topicKey()).conceptIds().size() == 1)) {
        return e.getKey();
      }
    }
    throw new IllegalStateException("fixture (a) has no N:1 concept with " + n + " single-concept topics");
  }

  /** A topic mapped to at least two concepts (1:N). */
  public String oneToManyTopic() {
    for (SyntheticMappingFixture.Topic t : fixture.topics()) {
      if (t.isMapped() && t.conceptIds().size() >= 2) {
        return t.topicKey();
      }
    }
    throw new IllegalStateException("fixture (a) has no 1:N topic");
  }

  /** A topic mapped to at least two concepts whose fan-in is that topic alone (a pure 1:N split). */
  public String pureOneToManyTopic() {
    for (SyntheticMappingFixture.Topic t : fixture.topics()) {
      if (t.isMapped() && t.conceptIds().size() >= 2
          && t.conceptIds().stream().allMatch(c -> fixture.conceptFanIn().get(c).size() == 1)) {
        return t.topicKey();
      }
    }
    throw new IllegalStateException("fixture (a) has no pure 1:N topic");
  }

  /** A topic mapped 1:1 (its single concept's fan-in is that topic alone). */
  public String oneToOneTopic() {
    for (SyntheticMappingFixture.Topic t : fixture.topics()) {
      if (t.isMapped() && t.conceptIds().size() == 1 && fixture.conceptFanIn().get(t.conceptIds().get(0)).size() == 1) {
        return t.topicKey();
      }
    }
    throw new IllegalStateException("fixture (a) has no 1:1 topic");
  }

  /** Two topics with disjoint concept sets (for re-topic tests). */
  public List<String> twoDisjointTopics() {
    String a = oneToOneTopic();
    for (SyntheticMappingFixture.Topic t : fixture.topics()) {
      if (t.isMapped() && t.conceptIds().size() == 1 && !t.topicKey().equals(a)
          && !t.conceptIds().get(0).equals(conceptsOf(a).get(0))
          && fixture.conceptFanIn().get(t.conceptIds().get(0)).size() == 1) {
        return List.of(a, t.topicKey());
      }
    }
    throw new IllegalStateException("fixture (a) has no two disjoint 1:1 topics");
  }

  @Override
  public ConceptResolution resolve(UUID curriculumVersionId, String rawTopicRef) {
    SyntheticMappingFixture.Topic t = byKey.get(rawTopicRef);
    if (!ready) {
      return ConceptResolution.unmapped(ResolutionOutcome.NOT_READY, null, null);
    }
    if (t == null) {
      return ConceptResolution.unmapped(ResolutionOutcome.UNKNOWN_TOPIC_KEY, fixture.mappingId(), fixture.catalogLabel());
    }
    if (!t.isMapped()) {
      return ConceptResolution.unmapped(ResolutionOutcome.NEEDS_CONCEPT, fixture.mappingId(), fixture.catalogLabel());
    }
    return new ConceptResolution(ResolutionOutcome.MAPPED, t.conceptIds(), fixture.mappingId(), fixture.catalogLabel());
  }

  @Override
  public TopicRefResolution curriculumTopicId(UUID curriculumVersionId, String rawTopicRef) {
    SyntheticMappingFixture.Topic t = byKey.get(rawTopicRef);
    if (t == null) {
      return TopicRefResolution.unresolved(TopicRefResolution.Outcome.UNKNOWN_REFERENCE);
    }
    return new TopicRefResolution(TopicRefResolution.Outcome.RESOLVED_CANONICAL_KEY, topicId(t.subjectKey(), t.topicKey()));
  }

  @Override
  public ConceptFanInResult conceptFanIn(UUID mappingId) {
    fanInCalls.incrementAndGet();
    if (!ready) {
      return new ConceptFanInResult.Unavailable(ResolutionOutcome.NOT_READY);
    }
    if (!fixture.mappingId().equals(mappingId)) {
      return new ConceptFanInResult.Unavailable(ResolutionOutcome.NO_EFFECTIVE_MAPPING);
    }
    TreeMap<UUID, List<UUID>> fan = new TreeMap<>(ConceptResolution.CONCEPT_ORDER);
    fixture
        .conceptFanIn()
        .forEach(
            (concept, keys) -> {
              List<UUID> ids = new ArrayList<>();
              keys.forEach(k -> ids.add(topicId(k.subjectKey(), k.topicKey())));
              fan.put(concept, ids);
            });
    return new ConceptFanInResult.Available(new ConceptFanIn(fixture.mappingId(), CURRICULUM_VERSION_ID, fan));
  }
}
