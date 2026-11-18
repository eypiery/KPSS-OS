package dev.kpssos.platform.curriculum.learningmap;

import dev.kpssos.platform.curriculum.CurriculumIdentity;
import dev.kpssos.platform.curriculum.CurriculumRegistryRepository;
import dev.kpssos.platform.curriculum.CurriculumSubject;
import dev.kpssos.platform.curriculum.CurriculumTopic;
import dev.kpssos.platform.curriculum.CurriculumVersion;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * Resolves a raw legacy topic reference to its deterministic {@code curriculum_topic_id} in an explicit curriculum version
 * (WAVE7_EXECUTION_BRIEF §1 C12, §2 T3 / T9). The chain:
 *
 * <ol>
 *   <li>a canonical topic key -> its subject ({@link CanonicalTopicKeyIndex}) -> {@code CurriculumIdentity.topicId(marker,
 *       subjectKey, topicKey)} -> present in the PUBLISHED version: {@link LegacyTopicReference.Outcome#RESOLVED_CANONICAL_KEY},
 *       else {@link LegacyTopicReference.Outcome#NOT_IN_VERSION};
 *   <li>otherwise a strict UUID -> the version's persisted {@code curriculum_topic.legacy_topic_id}: {@link
 *       LegacyTopicReference.Outcome#RESOLVED_LEGACY_UUID}, else {@link LegacyTopicReference.Outcome#UNKNOWN_REFERENCE};
 *   <li>SQL NULL: {@link LegacyTopicReference.Outcome#NULL_REFERENCE}; anything else: {@link
 *       LegacyTopicReference.Outcome#UNKNOWN_REFERENCE}.
 * </ol>
 *
 * {@code CurriculumLegacyIdMap} (UUID -> UUID) is NOT the join (C12). The version is read through the {@link
 * CurriculumRegistryRepository} port (read only: the learning-map assembly hands in a {@link ReadOnlyCurriculumRegistry})
 * and its topic index is cached per version — a published CurriculumVersion is immutable. A version that is not
 * published is a configuration / integrity failure and throws (fail closed), never "unknown".
 */
public final class LegacyTopicReferenceResolver {

  private static final Pattern STRICT_UUID =
      Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");

  private record VersionTopics(Map<UUID, UUID> subjectByTopicId, Map<UUID, UUID> topicByLegacyId) {}

  private final CanonicalTopicKeyIndex index;
  private final CurriculumRegistryRepository registry;
  private final Map<UUID, VersionTopics> versions = new ConcurrentHashMap<>();

  public LegacyTopicReferenceResolver(CanonicalTopicKeyIndex index, CurriculumRegistryRepository registry) {
    this.index = Objects.requireNonNull(index, "index");
    this.registry = Objects.requireNonNull(registry, "registry");
  }

  /**
   * Resolves one raw legacy {@code topic_id}.
   *
   * @throws IllegalArgumentException when {@code curriculumVersionId} is null (there is no implicit version)
   * @throws IllegalStateException when the version is not published
   */
  public LegacyTopicReference resolve(UUID curriculumVersionId, String rawTopicRef) {
    if (curriculumVersionId == null) {
      throw new IllegalArgumentException("an explicit curriculumVersionId is required");
    }
    if (rawTopicRef == null) {
      return LegacyTopicReference.unresolved(LegacyTopicReference.Outcome.NULL_REFERENCE);
    }
    VersionTopics topics = topicsOf(curriculumVersionId);
    Optional<UUID> canonical = index.topicId(rawTopicRef);
    if (canonical.isPresent()) {
      return topics.subjectByTopicId().containsKey(canonical.get())
          ? new LegacyTopicReference(LegacyTopicReference.Outcome.RESOLVED_CANONICAL_KEY, canonical.get())
          : LegacyTopicReference.unresolved(LegacyTopicReference.Outcome.NOT_IN_VERSION);
    }
    if (STRICT_UUID.matcher(rawTopicRef).matches()) {
      UUID topic = topics.topicByLegacyId().get(UUID.fromString(rawTopicRef));
      if (topic != null) {
        return new LegacyTopicReference(LegacyTopicReference.Outcome.RESOLVED_LEGACY_UUID, topic);
      }
    }
    return LegacyTopicReference.unresolved(LegacyTopicReference.Outcome.UNKNOWN_REFERENCE);
  }

  /**
   * Resolves one raw legacy {@code topic_id} and checks it against the row's raw {@code subject_id}: a resolved topic
   * that belongs to another subject is {@link LegacyTopicReference.Outcome#SUBJECT_MISMATCH} (never silently accepted).
   */
  public LegacyTopicReference resolve(UUID curriculumVersionId, String rawSubjectKey, String rawTopicRef) {
    LegacyTopicReference reference = resolve(curriculumVersionId, rawTopicRef);
    if (!reference.outcome().resolved()) {
      return reference;
    }
    UUID topicSubject = topicsOf(curriculumVersionId).subjectByTopicId().get(reference.curriculumTopicId());
    boolean matches =
        rawSubjectKey != null
            && !rawSubjectKey.isBlank()
            && CurriculumIdentity.subjectId(index.curriculumVersionMarker(), rawSubjectKey).equals(topicSubject);
    return matches ? reference : LegacyTopicReference.unresolved(LegacyTopicReference.Outcome.SUBJECT_MISMATCH);
  }

  private VersionTopics topicsOf(UUID curriculumVersionId) {
    return versions.computeIfAbsent(curriculumVersionId, this::load);
  }

  private VersionTopics load(UUID curriculumVersionId) {
    CurriculumVersion version =
        registry
            .findById(curriculumVersionId)
            .orElseThrow(() -> new IllegalStateException("curriculum version " + curriculumVersionId + " is not published"));
    Map<UUID, UUID> subjectByTopicId = new HashMap<>();
    Map<UUID, UUID> topicByLegacyId = new HashMap<>();
    for (CurriculumSubject subject : version.subjects()) {
      for (CurriculumTopic topic : subject.topics()) {
        subjectByTopicId.put(topic.id(), subject.id());
        if (topic.legacyTopicId() != null && topicByLegacyId.put(topic.legacyTopicId(), topic.id()) != null) {
          throw new IllegalStateException("legacy topic id " + topic.legacyTopicId() + " names two topics of one version");
        }
      }
    }
    return new VersionTopics(Map.copyOf(subjectByTopicId), Map.copyOf(topicByLegacyId));
  }
}
