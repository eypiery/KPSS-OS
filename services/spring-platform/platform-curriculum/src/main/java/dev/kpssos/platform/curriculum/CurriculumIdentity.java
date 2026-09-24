package dev.kpssos.platform.curriculum;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/**
 * Deterministic identity for the Curriculum Registry (MIGRATION_ROADMAP §M13.2: "the migration
 * generates stable curriculum_version_id / curriculum_subject_id / curriculum_topic_id").
 *
 * <h2>Algorithm</h2>
 *
 * A name-based UUID (RFC 4122 §4.3 / {@link UUID#nameUUIDFromBytes(byte[])}, MD5 digest) over a
 * stable, human-legible ASCII path built ONLY from:
 *
 * <ul>
 *   <li>a fixed namespace ({@value #NAMESPACE});
 *   <li>the curriculum version marker (e.g. {@code "1.0"}, {@code @kpss/curriculum}'s
 *       {@code CURRICULUM_VERSION}) — a new marker is a new {@code CurriculumVersion}, never a
 *       mutation of an existing one;
 *   <li>the subject's / topic's stable {@code key} (e.g. {@code "turkce"}, {@code
 *       "sozcukte-anlam"}) — the same content-addressable key already used across the platform
 *       (CURRICULUM-IDENTITY-NORMALIZE-A), NOT the legacy Postgres row UUID (§ — see {@link
 *       LegacyCurriculumSource}, that UUID is a live-database-only value this deterministic
 *       scheme does not and cannot depend on).
 * </ul>
 *
 * <h2>Properties this gives us</h2>
 *
 * <ul>
 *   <li><b>Repeatable</b> — the same (version marker, key) always hashes to the same UUID, on
 *       any machine, any run, no persisted counter or database round-trip required;
 *   <li><b>Restart-safe</b> — re-running the import after a crash recomputes the SAME ids, so a
 *       retried {@code INSERT} is a genuine idempotent replay, never a duplicate row;
 *   <li><b>Order-independent</b> — a subject's / topic's {@code sortOrder} is carried as
 *       ordinary row data, never hashed into the id, so re-ordering the source data does not
 *       silently mint new identities;
 *   <li><b>Rename-safe</b> — the id is derived from the stable {@code key}, never the
 *       display {@code name}, so correcting a display name does not silently mint a new
 *       identity for content that already has one.
 * </ul>
 *
 * <p>This is a Curriculum-Registry-local convention (this slice does not invent a platform-wide
 * id scheme). {@link UUID#nameUUIDFromBytes(byte[])} already appears throughout the Spring
 * platform's own test fixtures for the identical "stable id from stable string" purpose; this
 * class is the one, tested, documented, MAIN-scope home for it in this bounded context.
 */
public final class CurriculumIdentity {

  private static final String NAMESPACE = "kpss-os:curriculum-registry:v1";

  private CurriculumIdentity() {}

  /** The deterministic {@code curriculum_version_id} for a given curriculum version marker. */
  public static UUID versionId(String curriculumVersionMarker) {
    requireNonBlank(curriculumVersionMarker, "curriculumVersionMarker");
    return deterministic(NAMESPACE + ":version:" + curriculumVersionMarker);
  }

  /** The deterministic {@code curriculum_subject_id} for a subject key within one version. */
  public static UUID subjectId(String curriculumVersionMarker, String subjectKey) {
    requireNonBlank(curriculumVersionMarker, "curriculumVersionMarker");
    requireNonBlank(subjectKey, "subjectKey");
    return deterministic(NAMESPACE + ":version:" + curriculumVersionMarker + ":subject:" + subjectKey);
  }

  /** The deterministic {@code curriculum_topic_id} for a topic key within one subject/version. */
  public static UUID topicId(String curriculumVersionMarker, String subjectKey, String topicKey) {
    requireNonBlank(curriculumVersionMarker, "curriculumVersionMarker");
    requireNonBlank(subjectKey, "subjectKey");
    requireNonBlank(topicKey, "topicKey");
    return deterministic(
        NAMESPACE + ":version:" + curriculumVersionMarker + ":subject:" + subjectKey + ":topic:" + topicKey);
  }

  private static UUID deterministic(String name) {
    return UUID.nameUUIDFromBytes(name.getBytes(StandardCharsets.UTF_8));
  }

  private static void requireNonBlank(String value, String field) {
    if (value == null || value.isBlank()) {
      throw new IllegalArgumentException(field + " must not be blank");
    }
  }
}
