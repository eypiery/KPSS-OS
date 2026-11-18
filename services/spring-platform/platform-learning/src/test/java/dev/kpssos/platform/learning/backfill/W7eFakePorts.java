package dev.kpssos.platform.learning.backfill;

import dev.kpssos.platform.learning.domain.mapping.SyntheticMappingFixture;
import dev.kpssos.platform.learning.port.ConceptFanIn;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.ConceptResolutionPort;
import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.LearnerBaselinePage;
import dev.kpssos.platform.learning.port.LearnerEligibility;
import dev.kpssos.platform.learning.port.LearnerEligibilityPort;
import dev.kpssos.platform.learning.port.MigratedPreparationPort;
import dev.kpssos.platform.learning.port.PreparationScope;
import dev.kpssos.platform.learning.port.ProgressBaselinePort;
import dev.kpssos.platform.learning.port.ResolutionOutcome;
import dev.kpssos.platform.learning.port.TopicRefResolution;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * W7-E test fakes of the four Learning ports (WAVE7_EXECUTION_BRIEF §2 T9: the fake {@code ConceptResolutionPort}
 * answers from W7-D2's committed synthetic sealed-mapping fixtures, classpath-loaded through {@link
 * SyntheticMappingFixture}). Synthetic values only — no real learner data.
 *
 * <p>Topic ids are derived deterministically by {@link #topicId} (a test-local stand-in for {@code
 * CurriculumIdentity.topicId}, which platform-learning cannot see); the fan-in maps each fixture topic through the SAME
 * derivation, as T9 requires.
 */
public final class W7eFakePorts {

  public static final UUID CURRICULUM_VERSION = UUID.fromString("0e000000-0000-4000-8000-000000000001");
  public static final UUID EXAM_VERSION = UUID.fromString("0e000000-0000-4000-8000-000000000002");

  private W7eFakePorts() {}

  /** The test derivation of a curriculum topic id. */
  public static UUID topicId(String subjectKey, String topicKey) {
    return UUID.nameUUIDFromBytes(("w7e-test-topic:" + subjectKey + "/" + topicKey).getBytes(StandardCharsets.UTF_8));
  }

  /** The attributed baseline Preparation of a learner (deterministic). */
  public static UUID preparationOf(UUID userId) {
    return UUID.nameUUIDFromBytes(("w7e-test-preparation:" + userId).getBytes(StandardCharsets.UTF_8));
  }

  // ------------------------------------------------------------------------------------------------ baseline

  /** An in-memory baseline: learners in uuid order, keyset paging exactly as the route does. */
  public static final class FakeBaseline implements ProgressBaselinePort {
    private final TreeMap<String, LearnerBaseline> learners = new TreeMap<>();
    public final AtomicInteger pages = new AtomicInteger();

    public FakeBaseline put(LearnerBaseline learner) {
      learners.put(learner.userId().toString(), learner);
      return this;
    }

    public FakeBaseline remove(UUID userId) {
      learners.remove(userId.toString());
      return this;
    }

    @Override
    public LearnerBaselinePage fetchPage(UUID afterUserId, int limit) {
      if (limit < 1 || limit > LearnerBaselinePage.MAX_LEARNERS) {
        throw new IllegalArgumentException("limit 1..20");
      }
      pages.incrementAndGet();
      SortedMap<String, LearnerBaseline> tail = afterUserId == null ? learners : learners.tailMap(afterUserId.toString(), false);
      List<LearnerBaseline> page = new ArrayList<>();
      for (LearnerBaseline l : tail.values()) {
        if (page.size() == limit) {
          break;
        }
        page.add(l);
      }
      boolean more = tail.size() > page.size();
      return new LearnerBaselinePage(page, more ? page.get(page.size() - 1).userId() : null);
    }
  }

  // ------------------------------------------------------------------------------------------------ eligibility / scope

  public static final class FakeEligibility implements LearnerEligibilityPort {
    public final Map<UUID, LearnerEligibility> answers = new HashMap<>();

    @Override
    public LearnerEligibility eligibilityOf(UUID userId) {
      return answers.getOrDefault(userId, LearnerEligibility.ELIGIBLE);
    }
  }

  public static final class FakePreparations implements MigratedPreparationPort {
    public final Map<UUID, PreparationScope> answers = new HashMap<>();

    @Override
    public PreparationScope scopeOf(UUID userId) {
      return answers.getOrDefault(userId, new PreparationScope.Attributed(preparationOf(userId), CURRICULUM_VERSION, EXAM_VERSION));
    }
  }

  // ------------------------------------------------------------------------------------------------ concept resolution

  /** Which mapping state the fake answers for. */
  public enum MappingState {
    /** T9 fixture (a): readiness READY, every topic MAPPED, fan-in Available. */
    READY,
    /** T9 fixture (b): sealed but NOT_READY (needs_concept topics): resolutions NOT_READY, fan-in Unavailable(NOT_READY). */
    SEALED_NOT_READY,
    /** No effective sealed mapping: resolutions NO_EFFECTIVE_MAPPING, fan-in Unavailable(NO_EFFECTIVE_MAPPING). */
    UNSEALED
  }

  /** A fake {@link ConceptResolutionPort} over a synthetic fixture. */
  public static final class FixtureConceptPort implements ConceptResolutionPort {
    public final SyntheticMappingFixture fixture;
    public final MappingState state;
    /** Pre-normalisation Core topic UUIDs (text) that resolve through {@code legacy_topic_id} to a fixture topic. */
    public final Map<String, SyntheticMappingFixture.TopicKey> legacyUuids = new HashMap<>();
    public final AtomicInteger fanInCalls = new AtomicInteger();
    private final Map<String, SyntheticMappingFixture.Topic> byKey = new HashMap<>();

    public FixtureConceptPort(MappingState state) {
      this.state = state;
      this.fixture =
          SyntheticMappingFixture.load(
              state == MappingState.SEALED_NOT_READY ? SyntheticMappingFixture.Variant.NOT_READY : SyntheticMappingFixture.Variant.READY);
      fixture.topics().forEach(t -> byKey.put(t.topicKey(), t));
    }

    public UUID mappingId() {
      return fixture.mappingId();
    }

    private SyntheticMappingFixture.Topic topic(String raw) {
      SyntheticMappingFixture.Topic t = byKey.get(raw);
      if (t != null) {
        return t;
      }
      SyntheticMappingFixture.TopicKey legacy = legacyUuids.get(raw);
      return legacy == null ? null : fixture.topicsByKey().get(legacy);
    }

    @Override
    public ConceptResolution resolve(UUID curriculumVersionId, String rawTopicRef) {
      if (!CURRICULUM_VERSION.equals(curriculumVersionId) || state == MappingState.UNSEALED) {
        return ConceptResolution.unmapped(ResolutionOutcome.NO_EFFECTIVE_MAPPING, null, null);
      }
      if (state == MappingState.SEALED_NOT_READY) {
        return ConceptResolution.unmapped(ResolutionOutcome.NOT_READY, fixture.mappingId(), fixture.catalogLabel());
      }
      SyntheticMappingFixture.Topic t = topic(rawTopicRef);
      if (t == null) {
        return ConceptResolution.unmapped(ResolutionOutcome.UNKNOWN_TOPIC_KEY, fixture.mappingId(), fixture.catalogLabel());
      }
      return new ConceptResolution(ResolutionOutcome.MAPPED, t.conceptIds(), fixture.mappingId(), fixture.catalogLabel());
    }

    @Override
    public TopicRefResolution curriculumTopicId(UUID curriculumVersionId, String rawTopicRef) {
      if (!CURRICULUM_VERSION.equals(curriculumVersionId)) {
        return TopicRefResolution.unresolved(TopicRefResolution.Outcome.NOT_IN_VERSION);
      }
      SyntheticMappingFixture.Topic t = byKey.get(rawTopicRef);
      if (t != null) {
        return new TopicRefResolution(TopicRefResolution.Outcome.RESOLVED_CANONICAL_KEY, topicId(t.subjectKey(), t.topicKey()));
      }
      SyntheticMappingFixture.TopicKey legacy = legacyUuids.get(rawTopicRef);
      if (legacy != null) {
        return new TopicRefResolution(TopicRefResolution.Outcome.RESOLVED_LEGACY_UUID, topicId(legacy.subjectKey(), legacy.topicKey()));
      }
      return TopicRefResolution.unresolved(TopicRefResolution.Outcome.UNKNOWN_REFERENCE);
    }

    @Override
    public ConceptFanInResult conceptFanIn(UUID mappingId) {
      fanInCalls.incrementAndGet();
      if (state == MappingState.UNSEALED) {
        return new ConceptFanInResult.Unavailable(ResolutionOutcome.NO_EFFECTIVE_MAPPING);
      }
      if (state == MappingState.SEALED_NOT_READY || !fixture.mappingId().equals(mappingId)) {
        return new ConceptFanInResult.Unavailable(ResolutionOutcome.NOT_READY);
      }
      return new ConceptFanInResult.Available(fanIn());
    }

    /** The fixture's whole per-concept fan-in, each topic mapped by {@link #topicId}. */
    public ConceptFanIn fanIn() {
      Map<UUID, List<UUID>> fan = new HashMap<>();
      fixture.conceptFanIn().forEach((c, keys) -> fan.put(c, keys.stream().map(k -> topicId(k.subjectKey(), k.topicKey())).toList()));
      return new ConceptFanIn(fixture.mappingId(), CURRICULUM_VERSION, new TreeMap<>(fan));
    }

    /** A concept with exactly one fan-in topic that maps only to it (1:1). */
    public UUID oneToOneConcept() {
      return find(1, 1);
    }

    /** A concept with a fan-in of at least two topics, each mapping only to it (N:1). */
    public UUID manyToOneConcept() {
      return find(2, 1);
    }

    /** A topic mapped to at least two concepts (1:N). */
    public SyntheticMappingFixture.Topic oneToManyTopic() {
      return fixture.topics().stream().filter(t -> t.conceptIds().size() >= 2).findFirst().orElseThrow();
    }

    public List<SyntheticMappingFixture.TopicKey> fanInOf(UUID concept) {
      return fixture.conceptFanIn().get(concept);
    }

    private UUID find(int minFanIn, int topicFanOut) {
      for (Map.Entry<UUID, List<SyntheticMappingFixture.TopicKey>> e : fixture.conceptFanIn().entrySet()) {
        List<SyntheticMappingFixture.TopicKey> keys = e.getValue();
        boolean sized = minFanIn == 1 ? keys.size() == 1 : keys.size() >= minFanIn;
        if (sized && keys.stream().allMatch(k -> fixture.topicsByKey().get(k).conceptIds().size() == topicFanOut)) {
          return e.getKey();
        }
      }
      throw new IllegalStateException("fixture has no such concept");
    }
  }

  /** The answer modes of a {@link SwitchableConceptPort}. */
  public enum SwitchMode {
    /** Fixture (a), READY: resolutions MAPPED, fan-in Available. */
    READY,
    /**
     * Resolutions MAPPED (fixture (a)) but the fan-in answers {@code Unavailable(NOT_READY)}: the production shape of H's
     * adapter when the mapping is not the effective one or readiness flipped between the two calls (e.g. a redirected
     * concept, CONCEPT_NOT_USABLE).
     */
    MAPPED_FAN_IN_UNAVAILABLE,
    /** Fixture (b), sealed but NOT_READY. */
    SEALED_NOT_READY,
    /** No effective sealed mapping. */
    UNSEALED
  }

  /**
   * A {@link ConceptResolutionPort} whose answers a test switches between invocations of ONE backfill service instance
   * (readiness can change over the life of the singleton bean). Counts every port call.
   */
  public static final class SwitchableConceptPort implements ConceptResolutionPort {
    public final FixtureConceptPort ready = new FixtureConceptPort(MappingState.READY);
    private final FixtureConceptPort notReady = new FixtureConceptPort(MappingState.SEALED_NOT_READY);
    private final FixtureConceptPort unsealed = new FixtureConceptPort(MappingState.UNSEALED);
    public volatile SwitchMode mode = SwitchMode.READY;
    public final AtomicInteger fanInCalls = new AtomicInteger();
    public final AtomicInteger resolveCalls = new AtomicInteger();

    private FixtureConceptPort delegate() {
      return switch (mode) {
        case READY, MAPPED_FAN_IN_UNAVAILABLE -> ready;
        case SEALED_NOT_READY -> notReady;
        case UNSEALED -> unsealed;
      };
    }

    @Override
    public ConceptResolution resolve(UUID curriculumVersionId, String rawTopicRef) {
      resolveCalls.incrementAndGet();
      return delegate().resolve(curriculumVersionId, rawTopicRef);
    }

    @Override
    public TopicRefResolution curriculumTopicId(UUID curriculumVersionId, String rawTopicRef) {
      return ready.curriculumTopicId(curriculumVersionId, rawTopicRef);
    }

    @Override
    public ConceptFanInResult conceptFanIn(UUID mappingId) {
      fanInCalls.incrementAndGet();
      if (mode == SwitchMode.MAPPED_FAN_IN_UNAVAILABLE) {
        return new ConceptFanInResult.Unavailable(ResolutionOutcome.NOT_READY);
      }
      return delegate().conceptFanIn(mappingId);
    }
  }
}
