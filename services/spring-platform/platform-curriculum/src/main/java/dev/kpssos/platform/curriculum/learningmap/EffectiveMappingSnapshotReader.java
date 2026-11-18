package dev.kpssos.platform.curriculum.learningmap;

import dev.kpssos.platform.curriculum.EffectiveMapping;
import dev.kpssos.platform.curriculum.TopicConceptMapping;
import dev.kpssos.platform.curriculum.TopicConceptMappingRepository;
import dev.kpssos.platform.curriculum.TopicMappingEntry;
import dev.kpssos.platform.curriculum.ConceptRef;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Reads a curriculum version's EFFECTIVE (sealed) mapping whole (WAVE7_EXECUTION_BRIEF §2 T3 / T12, §4 W7-H): the seal
 * ({@code findEffective}) plus the sealed artifact's entries and links ({@code findMapping}). Only an effective mapping
 * is ever served; a draft artifact or a superseded id is invisible. A seal whose artifact cannot be read is an integrity
 * failure and throws (fail closed).
 */
public final class EffectiveMappingSnapshotReader {

  private final TopicConceptMappingRepository repository;

  public EffectiveMappingSnapshotReader(TopicConceptMappingRepository repository) {
    this.repository = Objects.requireNonNull(repository, "repository");
  }

  /** The effective mapping of {@code curriculumVersionId}, or empty when the version has none. */
  public Optional<EffectiveMappingSnapshot> read(UUID curriculumVersionId) {
    if (curriculumVersionId == null) throw new IllegalArgumentException("an explicit curriculumVersionId is required");
    Optional<EffectiveMapping> seal = repository.findEffective(curriculumVersionId);
    if (seal.isEmpty()) return Optional.empty();
    TopicConceptMapping mapping =
        repository
            .findMapping(seal.get().mappingId())
            .orElseThrow(() -> new IllegalStateException("the effective mapping " + seal.get().mappingId() + " has no artifact"));
    if (!mapping.curriculumVersionId().equals(curriculumVersionId)) {
      throw new IllegalStateException("the effective mapping " + mapping.id() + " belongs to another curriculum version");
    }
    return Optional.of(snapshot(seal.get(), mapping));
  }

  /**
   * The mapping {@code mappingId} — only when it is the EFFECTIVE mapping of its own curriculum version; empty for an
   * unknown id, an unsealed draft, or an artifact that is not the version's effective one.
   */
  public Optional<EffectiveMappingSnapshot> readEffective(UUID mappingId) {
    if (mappingId == null) throw new IllegalArgumentException("mappingId is required");
    Optional<TopicConceptMapping> mapping = repository.findMapping(mappingId);
    if (mapping.isEmpty()) return Optional.empty();
    Optional<EffectiveMapping> seal = repository.findEffective(mapping.get().curriculumVersionId());
    if (seal.isEmpty() || !seal.get().mappingId().equals(mappingId)) return Optional.empty();
    return Optional.of(snapshot(seal.get(), mapping.get()));
  }

  private static EffectiveMappingSnapshot snapshot(EffectiveMapping seal, TopicConceptMapping mapping) {
    Map<UUID, EffectiveMappingSnapshot.TopicFanOut> topics = new LinkedHashMap<>();
    for (TopicMappingEntry entry : mapping.entries()) {
      List<UUID> concepts = entry.concepts().stream().map(ConceptRef::id).toList();
      topics.put(entry.curriculumTopicId(), new EffectiveMappingSnapshot.TopicFanOut(entry.disposition(), concepts));
    }
    return EffectiveMappingSnapshot.of(seal.mappingId(), seal.curriculumVersionId(), seal.catalogLabel(), topics);
  }
}
