package dev.kpssos.platform.app.learning;

import dev.kpssos.platform.curriculum.TopicConceptMappingLookup;
import dev.kpssos.platform.curriculum.TopicConceptResolution;
import dev.kpssos.platform.curriculum.learningmap.EffectiveMappingSnapshot;
import dev.kpssos.platform.curriculum.learningmap.EffectiveMappingSnapshotReader;
import dev.kpssos.platform.curriculum.learningmap.LearningMappingReadiness;
import dev.kpssos.platform.curriculum.learningmap.LegacyTopicReference;
import dev.kpssos.platform.curriculum.learningmap.LegacyTopicReferenceResolver;
import dev.kpssos.platform.learning.port.ConceptFanIn;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.ConceptResolutionPort;
import dev.kpssos.platform.learning.port.ResolutionOutcome;
import dev.kpssos.platform.learning.port.TopicRefResolution;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The composition-root {@link ConceptResolutionPort} (WAVE7_EXECUTION_BRIEF §1 C12, §2 T3 / T9 / T12; constructor fixed
 * by T12). Spring-free, so W7-K's parity CLI builds it by constructor from {@code LearningMapAssembly}.
 *
 * <ul>
 *   <li>{@link #curriculumTopicId}: the deterministic topic id through the {@link LegacyTopicReferenceResolver} — needs no
 *       concept mapping and no readiness (topic-level rows, T9);
 *   <li>{@link #resolve}: an unresolvable reference answers {@code UNKNOWN_TOPIC_KEY} / {@code
 *       TOPIC_NOT_IN_EFFECTIVE_MAPPING}; otherwise readiness gates (T9): a version without an effective mapping is
 *       {@code NO_EFFECTIVE_MAPPING}, any other non-READY verdict ({@code NEEDS_CONCEPT_TOPICS}, a synthetic label outside
 *       the test profile, {@code CONCEPT_NOT_USABLE} — a redirected concept is never followed, D-W7-15 — or a catalog
 *       that answers {@code SHADOW_NOT_READY}) is {@code NOT_READY}; only under READY does the {@link
 *       TopicConceptMappingLookup} answer;
 *   <li>{@link #conceptFanIn}: {@code Available} with the effective mapping's whole per-concept fan-in ONLY when {@code
 *       mappingId} is the effective mapping of its version and readiness is READY for it; else {@code Unavailable}.
 * </ul>
 *
 * <p>Readiness is evaluated through a FRESH Knowledge Engine catalog view per evaluation and memoized per curriculum
 * version for at most {@link #DEFAULT_READINESS_MAX_AGE}: a sealed mapping is immutable, so only concept usability can
 * change, and a one-shot backfill or parity run must not issue one catalog query per learner topic. Any failure other
 * than the typed outcomes propagates (fail closed).
 */
public final class CurriculumConceptResolutionAdapter implements ConceptResolutionPort {

  /** How long one readiness verdict is reused for a curriculum version. */
  public static final Duration DEFAULT_READINESS_MAX_AGE = Duration.ofSeconds(30);

  private record Memo(LearningMappingReadiness.Verdict verdict, Instant at) {}

  private final LegacyTopicReferenceResolver resolver;
  private final TopicConceptMappingLookup lookup;
  private final LearningMappingReadiness readiness;
  private final EffectiveMappingSnapshotReader snapshotReader;
  private final Clock clock;
  private final Duration readinessMaxAge;
  private final Map<UUID, Memo> verdicts = new ConcurrentHashMap<>();

  public CurriculumConceptResolutionAdapter(
      LegacyTopicReferenceResolver resolver,
      TopicConceptMappingLookup lookup,
      LearningMappingReadiness readiness,
      EffectiveMappingSnapshotReader snapshotReader) {
    this(resolver, lookup, readiness, snapshotReader, Clock.systemUTC(), DEFAULT_READINESS_MAX_AGE);
  }

  CurriculumConceptResolutionAdapter(
      LegacyTopicReferenceResolver resolver,
      TopicConceptMappingLookup lookup,
      LearningMappingReadiness readiness,
      EffectiveMappingSnapshotReader snapshotReader,
      Clock clock,
      Duration readinessMaxAge) {
    this.resolver = Objects.requireNonNull(resolver, "resolver");
    this.lookup = Objects.requireNonNull(lookup, "lookup");
    this.readiness = Objects.requireNonNull(readiness, "readiness");
    this.snapshotReader = Objects.requireNonNull(snapshotReader, "snapshotReader");
    this.clock = Objects.requireNonNull(clock, "clock");
    this.readinessMaxAge = Objects.requireNonNull(readinessMaxAge, "readinessMaxAge");
  }

  @Override
  public TopicRefResolution curriculumTopicId(UUID curriculumVersionId, String rawTopicRef) {
    LegacyTopicReference reference = resolver.resolve(curriculumVersionId, rawTopicRef);
    return switch (reference.outcome()) {
      case RESOLVED_CANONICAL_KEY -> new TopicRefResolution(TopicRefResolution.Outcome.RESOLVED_CANONICAL_KEY, reference.curriculumTopicId());
      case RESOLVED_LEGACY_UUID -> new TopicRefResolution(TopicRefResolution.Outcome.RESOLVED_LEGACY_UUID, reference.curriculumTopicId());
      case NOT_IN_VERSION -> TopicRefResolution.unresolved(TopicRefResolution.Outcome.NOT_IN_VERSION);
      case NULL_REFERENCE, UNKNOWN_REFERENCE, SUBJECT_MISMATCH -> TopicRefResolution.unresolved(TopicRefResolution.Outcome.UNKNOWN_REFERENCE);
    };
  }

  @Override
  public ConceptResolution resolve(UUID curriculumVersionId, String rawTopicRef) {
    TopicRefResolution topic = curriculumTopicId(curriculumVersionId, rawTopicRef);
    if (!topic.outcome().resolved()) {
      ResolutionOutcome outcome =
          topic.outcome() == TopicRefResolution.Outcome.NOT_IN_VERSION
              ? ResolutionOutcome.TOPIC_NOT_IN_EFFECTIVE_MAPPING
              : ResolutionOutcome.UNKNOWN_TOPIC_KEY;
      return ConceptResolution.unmapped(outcome, null, null);
    }
    LearningMappingReadiness.Verdict verdict = verdictOf(curriculumVersionId);
    if (verdict.kind() == LearningMappingReadiness.Kind.NO_EFFECTIVE_MAPPING) {
      return ConceptResolution.unmapped(ResolutionOutcome.NO_EFFECTIVE_MAPPING, null, null);
    }
    if (!verdict.ready()) {
      return ConceptResolution.unmapped(ResolutionOutcome.NOT_READY, verdict.mappingId(), verdict.catalogLabel());
    }
    TopicConceptResolution answer = lookup.resolve(curriculumVersionId, topic.curriculumTopicId());
    return switch (answer.outcome()) {
      case MAPPED -> new ConceptResolution(ResolutionOutcome.MAPPED, answer.conceptIds(), verdict.mappingId(), verdict.catalogLabel());
      case NEEDS_CONCEPT -> ConceptResolution.unmapped(ResolutionOutcome.NEEDS_CONCEPT, verdict.mappingId(), verdict.catalogLabel());
      case UNRESOLVED_AMBIGUOUS -> ConceptResolution.unmapped(ResolutionOutcome.UNRESOLVED_AMBIGUOUS, verdict.mappingId(), verdict.catalogLabel());
      case NO_EFFECTIVE_MAPPING -> ConceptResolution.unmapped(ResolutionOutcome.NO_EFFECTIVE_MAPPING, null, null);
      case TOPIC_NOT_IN_EFFECTIVE_MAPPING ->
          ConceptResolution.unmapped(ResolutionOutcome.TOPIC_NOT_IN_EFFECTIVE_MAPPING, verdict.mappingId(), verdict.catalogLabel());
    };
  }

  @Override
  public ConceptFanInResult conceptFanIn(UUID mappingId) {
    Objects.requireNonNull(mappingId, "mappingId");
    Optional<EffectiveMappingSnapshot> snapshot = snapshotReader.readEffective(mappingId);
    if (snapshot.isEmpty()) {
      return new ConceptFanInResult.Unavailable(ResolutionOutcome.NO_EFFECTIVE_MAPPING);
    }
    LearningMappingReadiness.Verdict verdict = verdictOf(snapshot.get().curriculumVersionId());
    if (verdict.kind() == LearningMappingReadiness.Kind.NO_EFFECTIVE_MAPPING) {
      return new ConceptFanInResult.Unavailable(ResolutionOutcome.NO_EFFECTIVE_MAPPING);
    }
    if (!verdict.ready() || !mappingId.equals(verdict.mappingId())) {
      return new ConceptFanInResult.Unavailable(ResolutionOutcome.NOT_READY);
    }
    EffectiveMappingSnapshot effective = snapshot.get();
    return new ConceptFanInResult.Available(new ConceptFanIn(effective.mappingId(), effective.curriculumVersionId(), effective.fanIn()));
  }

  /** The readiness verdict of a version, memoized for at most the configured age. */
  LearningMappingReadiness.Verdict verdictOf(UUID curriculumVersionId) {
    Instant now = clock.instant();
    Memo memo = verdicts.get(curriculumVersionId);
    if (memo != null && !now.isAfter(memo.at().plus(readinessMaxAge))) {
      return memo.verdict();
    }
    LearningMappingReadiness.Verdict verdict = readiness.evaluate(curriculumVersionId);
    verdicts.put(curriculumVersionId, new Memo(verdict, now));
    return verdict;
  }
}
