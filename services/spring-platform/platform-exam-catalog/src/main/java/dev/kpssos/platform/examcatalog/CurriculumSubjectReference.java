package dev.kpssos.platform.examcatalog;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/**
 * Computes a {@code curriculumSubjectId} REFERENCE value for {@link ExamVersionSection} — an
 * ID-only cross-context pointer into Curriculum Registry's {@code CurriculumSubject} (§M13.1:
 * "ID-only — never a database foreign key; Exam Catalog and Curriculum Registry never share a
 * schema or a direct DB relationship").
 *
 * <h2>Why this formula is DUPLICATED here, not imported</h2>
 *
 * Curriculum Registry's {@code CurriculumIdentity.subjectId(marker, key)} (platform-curriculum)
 * computes the exact same value. Exam Catalog does NOT depend on that class — importing it would
 * create a business-context-to-business-context code dependency, which §M28 / the ArchUnit
 * boundary rules for both contexts explicitly forbid ("a bounded context depends only on the
 * foundation + published contracts + itself"). Instead, the deterministic-ID FORMULA itself
 * (namespace + curriculum version marker + stable subject key, name-UUID hashed) is treated as a
 * cross-context ID CONVENTION documented in MIGRATION_ROADMAP §M13.2 — analogous to a wire
 * protocol both sides implement independently, not a shared kernel. Two independent, tiny,
 * side-effect-free implementations of the same public formula are preferred here over a code
 * dependency between two bounded contexts (Wave 3 W3-C — see also {@code KpssExamSource}'s
 * javadoc for how this value reaches the domain: supplied by the import source input, not
 * recomputed ad hoc inside the persistence/domain layer).
 *
 * <p>If Curriculum Registry's namespace or formula ever changes, this convention changes too —
 * by contract, not by a shared class. Both implementations are covered by tests that assert
 * concrete UUID literals for the real KPSS subject keys, so a drift is caught mechanically.
 */
final class CurriculumSubjectReference {

  /** Must stay byte-identical to platform-curriculum's {@code CurriculumIdentity} NAMESPACE. */
  private static final String NAMESPACE = "kpss-os:curriculum-registry:v1";

  private CurriculumSubjectReference() {}

  static UUID subjectId(String curriculumVersionMarker, String subjectKey) {
    if (curriculumVersionMarker == null || curriculumVersionMarker.isBlank()) {
      throw new IllegalArgumentException("curriculumVersionMarker must not be blank");
    }
    if (subjectKey == null || subjectKey.isBlank()) {
      throw new IllegalArgumentException("subjectKey must not be blank");
    }
    String name = NAMESPACE + ":version:" + curriculumVersionMarker + ":subject:" + subjectKey;
    return UUID.nameUUIDFromBytes(name.getBytes(StandardCharsets.UTF_8));
  }
}
