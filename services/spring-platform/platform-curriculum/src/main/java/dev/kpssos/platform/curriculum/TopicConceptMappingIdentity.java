package dev.kpssos.platform.curriculum;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

/**
 * Deterministic, content-addressed identity for a Topic -> Concept mapping artifact (MIGRATION_ROADMAP
 * §M13.2 deterministic-ID discipline, applied to §M13.3).
 *
 * <p>{@code artifactId = UUID-v3( namespace + curriculum_version_id + SHA-256(canonical content) )}
 *
 * <ul>
 *   <li>the SAME curriculum version and the SAME canonical content always give the SAME id — a
 *       repeated or restarted submit can never mint a second artifact;
 *   <li>a DIFFERENT curriculum_version_id gives a DIFFERENT id, so a mapping can never be confused
 *       with — or leak into — another version's;
 *   <li>different content gives a different id, so an artifact is never silently rewritten in place:
 *       a correction is a NEW artifact (and, once one is effective, a new CurriculumVersion);
 *   <li>entry order and concept order do not matter (canonical sort); producer label and timestamps
 *       are provenance and are NOT part of identity;
 *   <li>no physical database or shard identity is an input, and no random UUID is involved.
 * </ul>
 *
 * Concept ids are never generated here — they are supplied, ID-only, by whoever proposes the mapping.
 */
public final class TopicConceptMappingIdentity {

  private static final String NAMESPACE = "kpss-os:curriculum-registry:v1:topic-concept-mapping";

  private TopicConceptMappingIdentity() {}

  /** The canonical, order-independent text form of a mapping's content (the digest input). */
  static String canonicalText(List<TopicMappingEntry> entries) {
    StringBuilder text = new StringBuilder();
    entries.stream()
        .sorted(Comparator.comparing(e -> e.curriculumTopicId().toString()))
        .forEach(
            e -> {
              text.append(e.curriculumTopicId()).append('|').append(e.disposition().wire()).append('|').append(e.humanResolved() ? '1' : '0').append('|');
              boolean first = true;
              for (ConceptRef c : e.concepts()) { // already in canonical ascending order
                if (!first) text.append(',');
                text.append(c.id());
                first = false;
              }
              text.append('\n');
            });
    return text.toString();
  }

  /** Hex SHA-256 of {@link #canonicalText}. */
  public static String contentDigest(List<TopicMappingEntry> entries) {
    try {
      byte[] hash = MessageDigest.getInstance("SHA-256").digest(canonicalText(entries).getBytes(StandardCharsets.UTF_8));
      return HexFormat.of().formatHex(hash);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  public static UUID artifactId(UUID curriculumVersionId, String contentDigest) {
    if (curriculumVersionId == null) throw new IllegalArgumentException("curriculumVersionId is required");
    if (contentDigest == null || contentDigest.isBlank()) throw new IllegalArgumentException("contentDigest must not be blank");
    String name = NAMESPACE + ":version:" + curriculumVersionId + ":content:" + contentDigest;
    return UUID.nameUUIDFromBytes(name.getBytes(StandardCharsets.UTF_8));
  }

  public static UUID artifactId(UUID curriculumVersionId, List<TopicMappingEntry> entries) {
    return artifactId(curriculumVersionId, contentDigest(entries));
  }
}
