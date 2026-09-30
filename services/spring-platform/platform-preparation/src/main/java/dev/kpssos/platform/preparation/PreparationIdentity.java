package dev.kpssos.platform.preparation;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/**
 * Deterministic identity for the MIGRATED baseline Preparation (MIGRATION_ROADMAP §M13.4:
 * "deterministic {@code preparation_id} per {@code (user_id, KPSS, v1)}"). A name-based UUID
 * ({@link UUID#nameUUIDFromBytes(byte[])}, RFC 4122 §4.3) over a stable ASCII path: a fixed
 * namespace + the learner's canonical {@code sub} + the exam family code + the curriculum
 * version label.
 *
 * <ul>
 *   <li>identical tuple -> identical id, every run, every machine, regardless of the order the
 *       learners were enumerated in;
 *   <li>a different user, exam family or curriculum version -> a different id;
 *   <li>no random UUID for the migrated baseline — a restart never mints a new identity.
 * </ul>
 *
 * <p>A {@code user_created} Preparation does NOT use this: the accepted contract says its id "is
 * freshly generated" (caller-supplied, {@code preparation.create-preparation.v1.json}). This is a
 * Preparation-local convention, not a platform-wide id scheme. It depends on no other context's
 * code — the exam family code and curriculum label arrive as plain strings.
 */
public final class PreparationIdentity {

  private static final String NAMESPACE = "kpss-os:preparation:v1";

  private PreparationIdentity() {}

  public static UUID baselinePreparationId(UUID userId, String examCode, String curriculumVersionLabel) {
    if (userId == null) throw new IllegalArgumentException("userId must not be null");
    requireNonBlank(examCode, "examCode");
    requireNonBlank(curriculumVersionLabel, "curriculumVersionLabel");
    // UUID.toString() is the canonical lowercase hyphenated form, so equal UUIDs hash equally.
    String name =
        NAMESPACE + ":baseline:user:" + userId + ":exam:" + examCode + ":curriculum:" + curriculumVersionLabel;
    return UUID.nameUUIDFromBytes(name.getBytes(StandardCharsets.UTF_8));
  }

  private static void requireNonBlank(String value, String field) {
    if (value == null || value.isBlank()) {
      throw new IllegalArgumentException(field + " must not be blank");
    }
  }
}
