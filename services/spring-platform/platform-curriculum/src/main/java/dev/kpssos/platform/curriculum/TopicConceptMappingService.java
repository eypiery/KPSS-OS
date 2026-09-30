package dev.kpssos.platform.curriculum;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * The Topic -> Concept mapping governance workflow (MIGRATION_ROADMAP §M13.3): propose a candidate
 * artifact, record human review, validate against a {@link ConceptCatalogView}, and SEAL it to make it
 * the effective mapping of its curriculum version.
 *
 * <p>What this class does NOT do, by design: create, alias, merge, split, deprecate or look up a
 * Concept (Knowledge Engine's); read any Learning state; generate a mapping (no string matching, no
 * semantic guessing — a mapping is supplied by whoever proposes it); switch a "current" mapping (none
 * exists); or replace an effective mapping (a correction is a new CurriculumVersion). It publishes no
 * event and needs no outbox: no accepted contract defines one.
 *
 * <p>Identity: reviewer and sealing actor are plain Supabase Auth {@code sub} UUIDs supplied by a
 * trusted caller. Nothing here requires the reviewer to differ from whoever proposed the mapping —
 * that rule is not canonical, so it is not invented.
 */
public final class TopicConceptMappingService implements TopicConceptMappingLookup {

  private final TopicConceptMappingRepository mappings;
  private final CurriculumRegistryRepository curriculum;
  private final Clock clock;

  public TopicConceptMappingService(TopicConceptMappingRepository mappings, CurriculumRegistryRepository curriculum, Clock clock) {
    this.mappings = mappings;
    this.curriculum = curriculum;
    this.clock = clock;
  }

  /**
   * Proposes a candidate mapping artifact for a published CurriculumVersion. Idempotent: the same
   * version and content is the same artifact (a repeat or a restart is a no-op that returns it).
   * Partial candidates are fine — completeness is a condition of SEALING, not of proposing.
   *
   * @param producerLabel who or what proposed it — stored verbatim as provenance, never fabricated
   * @throws MappingRejectedException if the version is unknown, already has an effective mapping, or an
   *     entry names a topic that is not part of that version
   */
  public TopicConceptMapping submit(UUID curriculumVersionId, String producerLabel, List<TopicMappingEntry> entries) {
    if (curriculumVersionId == null) throw new IllegalArgumentException("curriculumVersionId is required");
    CurriculumVersion version = requireVersion(curriculumVersionId);
    if (mappings.findEffective(curriculumVersionId).isPresent()) {
      throw new MappingRejectedException(
          "curriculum version " + curriculumVersionId + " already has an effective mapping; a correction requires a NEW CurriculumVersion");
    }

    Set<UUID> versionTopics = topicIdsOf(version);
    for (TopicMappingEntry entry : entries) {
      if (!versionTopics.contains(entry.curriculumTopicId())) {
        throw new MappingRejectedException("topic " + entry.curriculumTopicId() + " is not part of curriculum version " + curriculumVersionId);
      }
    }

    TopicConceptMapping candidate = TopicConceptMapping.of(curriculumVersionId, producerLabel, now(), entries);
    Optional<TopicConceptMapping> existing = mappings.findMapping(candidate.id());
    if (existing.isPresent()) {
      if (existing.get().sameContentAs(candidate)) {
        return existing.get(); // idempotent replay: same version + same content = the same artifact
      }
      throw new MappingRejectedException("artifact " + candidate.id() + " already exists with different content");
    }
    mappings.submit(candidate);
    // a concurrent identical submission may have won: answer with the artifact that is really stored
    return mappings.findMapping(candidate.id()).orElse(candidate);
  }

  /**
   * Appends a human review record. {@code curriculumTopicId == null} records an artifact-level
   * {@link ReviewDecision#APPROVED} / {@link ReviewDecision#REJECTED}; a topic id records the
   * {@link ReviewDecision#RESOLVED} decision that settled an ambiguous topic (which must be flagged
   * human-resolved in the artifact). Refused once the version has an effective mapping.
   */
  public MappingReview recordReview(UUID mappingId, UUID curriculumTopicId, ReviewDecision decision, UUID reviewerId, String note) {
    TopicConceptMapping mapping = requireMapping(mappingId);
    if (mappings.findEffective(mapping.curriculumVersionId()).isPresent()) {
      throw new MappingRejectedException("the curriculum version already has an effective mapping; its evidence is frozen");
    }
    if (curriculumTopicId != null) {
      TopicMappingEntry entry =
          mapping.entries().stream()
              .filter(e -> e.curriculumTopicId().equals(curriculumTopicId))
              .findFirst()
              .orElseThrow(() -> new MappingRejectedException("topic " + curriculumTopicId + " is not part of mapping " + mappingId));
      if (!entry.humanResolved()) {
        throw new MappingRejectedException("topic " + curriculumTopicId + " is not flagged human-resolved; a RESOLVED decision does not apply");
      }
    }
    MappingReview review = new MappingReview(UUID.randomUUID(), mappingId, curriculumTopicId, decision, reviewerId, now(), note);
    mappings.appendReview(review);
    return review;
  }

  /**
   * Validates the artifact against {@code catalog} and, only if every check passes, SEALS it: it becomes
   * the ONE effective mapping of its curriculum version, frozen for good. The seal records the catalog
   * label and the validated counts.
   *
   * @throws MappingSealRejectedException carrying every violation, if it does not validate
   * @throws MappingRejectedException if the version already has an effective mapping
   */
  public EffectiveMapping seal(UUID mappingId, ConceptCatalogView catalog, UUID sealedBy) {
    if (catalog == null) throw new IllegalArgumentException("a ConceptCatalogView is required to validate a mapping");
    TopicConceptMapping mapping = requireMapping(mappingId);
    CurriculumVersion version = requireVersion(mapping.curriculumVersionId());
    if (mappings.findEffective(mapping.curriculumVersionId()).isPresent()) {
      throw new MappingRejectedException("curriculum version " + mapping.curriculumVersionId() + " already has an effective mapping");
    }

    Set<UUID> versionTopics = topicIdsOf(version);
    List<String> violations = MappingValidator.validate(mapping, versionTopics, mappings.findReviews(mappingId), catalog);
    if (!violations.isEmpty()) {
      throw new MappingSealRejectedException(violations);
    }

    MappingCoverageReport coverage = MappingCoverage.compute(versionTopics, mapping.entries());
    EffectiveMapping seal =
        new EffectiveMapping(
            mappingId,
            mapping.curriculumVersionId(),
            now(),
            sealedBy,
            catalog.catalogLabel(),
            coverage.totalTopics(),
            coverage.mappedTopics(),
            coverage.needsConceptTopics(),
            coverage.effectiveLinkCount());
    mappings.seal(seal);
    return seal;
  }

  public Optional<EffectiveMapping> effectiveMappingOf(UUID curriculumVersionId) {
    if (curriculumVersionId == null) throw new IllegalArgumentException("curriculumVersionId is required");
    return mappings.findEffective(curriculumVersionId);
  }

  /** Deterministic reconciliation of one persisted artifact against its curriculum version. */
  public MappingReconciliationReport reconcile(UUID mappingId) {
    TopicConceptMapping mapping = requireMapping(mappingId);
    CurriculumVersion version = requireVersion(mapping.curriculumVersionId());
    MappingCoverageReport coverage = MappingCoverage.compute(topicIdsOf(version), mapping.entries());

    Optional<EffectiveMapping> seal = mappings.findEffective(mapping.curriculumVersionId()).filter(s -> s.mappingId().equals(mappingId));
    boolean sealCountsMatch =
        seal.map(
                s ->
                    s.totalTopicCount() == coverage.totalTopics()
                        && s.mappedTopicCount() == coverage.mappedTopics()
                        && s.needsConceptTopicCount() == coverage.needsConceptTopics()
                        && s.linkCount() == coverage.effectiveLinkCount())
            .orElse(true);
    return new MappingReconciliationReport(coverage, mapping.hasDerivedIdentity(), seal.isPresent(), sealCountsMatch);
  }

  @Override
  public TopicConceptResolution resolve(UUID curriculumVersionId, UUID curriculumTopicId) {
    if (curriculumVersionId == null || curriculumTopicId == null) {
      throw new IllegalArgumentException("an explicit curriculumVersionId AND curriculumTopicId are required — there is no implicit current mapping");
    }
    return mappings.resolve(curriculumVersionId, curriculumTopicId);
  }

  private CurriculumVersion requireVersion(UUID id) {
    return curriculum.findById(id).orElseThrow(() -> new MappingRejectedException("unknown CurriculumVersion " + id));
  }

  private TopicConceptMapping requireMapping(UUID id) {
    if (id == null) throw new IllegalArgumentException("mappingId is required");
    return mappings.findMapping(id).orElseThrow(() -> new MappingRejectedException("unknown mapping artifact " + id));
  }

  private static Set<UUID> topicIdsOf(CurriculumVersion version) {
    Set<UUID> topics = new HashSet<>();
    for (CurriculumSubject subject : version.subjects()) {
      for (CurriculumTopic topic : subject.topics()) {
        topics.add(topic.id());
      }
    }
    return topics;
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }
}
