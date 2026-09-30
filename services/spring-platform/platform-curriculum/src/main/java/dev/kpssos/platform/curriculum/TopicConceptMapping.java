package dev.kpssos.platform.curriculum;

import java.time.Instant;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * A Topic -> Concept mapping ARTIFACT, bound to exactly ONE {@code curriculum_version_id}
 * (PLATFORM_ARCHITECTURE §FTA9 / §FTA10: the mapping is versioned with, and owned alongside, the
 * curriculum version; MIGRATION_ROADMAP §M13.3 {@code (curriculum_version_id, curriculum_topic_id)
 * -> concept_id[]}).
 *
 * <p>An artifact is IMMUTABLE evidence: nothing here is ever updated. Before it is sealed it is a
 * candidate; a candidate becomes the EFFECTIVE mapping of its version only through {@link
 * TopicConceptMappingService#seal}. There is no "latest mapping" and no pointer to repoint — the id is
 * derived from the version and the content ({@link TopicConceptMappingIdentity}), so different
 * content is a different artifact rather than an edit.
 *
 * <p>Attachment: the CurriculumVersion this binds to was published (W3-B) WITHOUT a mapping, so the
 * mapping is attached after publication — an explicit migration-compatibility situation recorded on
 * the persisted artifact ({@code attachment = post_publication_migration}). The normal semantics — a
 * mapping born with its version — belong to a later slice.
 *
 * <p>{@code producerLabel} and {@code generatedAt} are provenance only (who/what proposed it, when);
 * they are NOT identity. The label is caller-supplied and stored verbatim — never fabricated.
 */
public record TopicConceptMapping(
    UUID id, UUID curriculumVersionId, String producerLabel, Instant generatedAt, List<TopicMappingEntry> entries) {

  public TopicConceptMapping {
    if (id == null) throw new IllegalArgumentException("id is required");
    if (curriculumVersionId == null) throw new IllegalArgumentException("curriculumVersionId is required");
    if (producerLabel == null || producerLabel.isBlank()) throw new IllegalArgumentException("producerLabel is required");
    if (generatedAt == null) throw new IllegalArgumentException("generatedAt is required");
    if (entries == null || entries.isEmpty()) throw new IllegalArgumentException("entries must be non-empty");

    Set<UUID> topics = new HashSet<>();
    for (TopicMappingEntry e : entries) {
      if (!topics.add(e.curriculumTopicId())) {
        throw new IllegalArgumentException("a topic may have exactly ONE disposition, duplicated: " + e.curriculumTopicId());
      }
    }
    entries = entries.stream().sorted(Comparator.comparing(e -> e.curriculumTopicId().toString())).toList();
  }

  /** Builds an artifact whose id is DERIVED from the version and the canonical content. */
  public static TopicConceptMapping of(
      UUID curriculumVersionId, String producerLabel, Instant generatedAt, List<TopicMappingEntry> entries) {
    return new TopicConceptMapping(
        TopicConceptMappingIdentity.artifactId(curriculumVersionId, entries), curriculumVersionId, producerLabel, generatedAt, entries);
  }

  public String contentDigest() {
    return TopicConceptMappingIdentity.contentDigest(entries);
  }

  /** True iff {@link #id()} is exactly the identity derived from this artifact's version and content. */
  public boolean hasDerivedIdentity() {
    return id.equals(TopicConceptMappingIdentity.artifactId(curriculumVersionId, entries));
  }

  /** Content equality for idempotent replay: version + entries (provenance is not identity). */
  public boolean sameContentAs(TopicConceptMapping other) {
    return other != null
        && id.equals(other.id)
        && curriculumVersionId.equals(other.curriculumVersionId)
        && entries.equals(other.entries);
  }
}
