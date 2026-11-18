package dev.kpssos.platform.learning.parity;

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

/**
 * A fake {@link ConceptResolutionPort} over W7-D2's synthetic sealed-mapping fixtures (WAVE7_EXECUTION_BRIEF §2 T9):
 * fixture (a) answers READY with its resolutions keyed by topic key and its whole per-concept fan-in; fixture (b)
 * answers {@code NOT_READY} / {@code Unavailable(NOT_READY)}. Topic ids are derived as {@code
 * CurriculumIdentity.topicId("1.0", subjectKey, topicKey)} (name-based UUID; platform-learning cannot see the curriculum
 * class, so the derivation is repeated here and pinned in the TypeScript test against {@code keNameUuidFromBytes}).
 */
final class SyntheticConceptResolutionPort implements ConceptResolutionPort {

  /** {@code CurriculumIdentity.versionId("1.0")} = {@code BaselineTarget.KPSS_V1.curriculumVersionId()}. */
  static final UUID CURRICULUM_VERSION_ID = UUID.fromString("eca4be84-ec50-3637-b097-af5146bcec10");

  private final SyntheticMappingFixture fixture;
  private final boolean ready;
  private final Map<String, SyntheticMappingFixture.Topic> byKey = new TreeMap<>();

  SyntheticConceptResolutionPort(SyntheticMappingFixture.Variant variant) {
    this.fixture = SyntheticMappingFixture.load(variant);
    this.ready = variant == SyntheticMappingFixture.Variant.READY;
    for (SyntheticMappingFixture.Topic t : fixture.topics()) byKey.put(t.topicKey(), t);
  }

  static UUID topicId(String subjectKey, String topicKey) {
    String name = "kpss-os:curriculum-registry:v1:version:1.0:subject:" + subjectKey + ":topic:" + topicKey;
    return UUID.nameUUIDFromBytes(name.getBytes(StandardCharsets.UTF_8));
  }

  SyntheticMappingFixture fixture() {
    return fixture;
  }

  UUID mappingId() {
    return fixture.mappingId();
  }

  @Override
  public ConceptResolution resolve(UUID curriculumVersionId, String rawTopicRef) {
    SyntheticMappingFixture.Topic t = byKey.get(rawTopicRef);
    if (t == null) return ConceptResolution.unmapped(ResolutionOutcome.UNKNOWN_TOPIC_KEY, null, null);
    if (!ready) return ConceptResolution.unmapped(ResolutionOutcome.NOT_READY, fixture.mappingId(), fixture.catalogLabel());
    return new ConceptResolution(ResolutionOutcome.MAPPED, t.conceptIds(), fixture.mappingId(), fixture.catalogLabel());
  }

  @Override
  public TopicRefResolution curriculumTopicId(UUID curriculumVersionId, String rawTopicRef) {
    SyntheticMappingFixture.Topic t = byKey.get(rawTopicRef);
    if (t == null) return TopicRefResolution.unresolved(TopicRefResolution.Outcome.UNKNOWN_REFERENCE);
    return new TopicRefResolution(TopicRefResolution.Outcome.RESOLVED_CANONICAL_KEY, topicId(t.subjectKey(), t.topicKey()));
  }

  @Override
  public ConceptFanInResult conceptFanIn(UUID mappingId) {
    if (!ready) return new ConceptFanInResult.Unavailable(ResolutionOutcome.NOT_READY);
    if (!fixture.mappingId().equals(mappingId)) return new ConceptFanInResult.Unavailable(ResolutionOutcome.NO_EFFECTIVE_MAPPING);
    TreeMap<UUID, List<UUID>> fanIn = new TreeMap<>(ConceptResolution.CONCEPT_ORDER);
    fixture.conceptFanIn().forEach((concept, keys) -> {
      List<UUID> ids = new ArrayList<>();
      for (SyntheticMappingFixture.TopicKey k : keys) ids.add(topicId(k.subjectKey(), k.topicKey()));
      fanIn.put(concept, ids);
    });
    return new ConceptFanInResult.Available(new ConceptFanIn(mappingId, CURRICULUM_VERSION_ID, fanIn));
  }
}
