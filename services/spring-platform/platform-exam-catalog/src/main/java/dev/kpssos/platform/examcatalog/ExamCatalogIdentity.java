package dev.kpssos.platform.examcatalog;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/**
 * Deterministic identity for the Exam Catalog (MIGRATION_ROADMAP §M13.1/§M13.2 deterministic-ID
 * discipline, mirrored from platform-curriculum's {@code CurriculumIdentity} — see that class's
 * javadoc for the full rationale). A name-based UUID ({@link UUID#nameUUIDFromBytes(byte[])},
 * RFC 4122 §4.3) over a stable ASCII path: a fixed namespace + the exam family code (e.g.
 * {@code "kpss"}) and/or the exam version marker (e.g. {@code "1.0"}).
 *
 * <ul>
 *   <li>same exam family code -> same {@code examDefinitionId}, every run, every machine;
 *   <li>same (code, version marker) -> same {@code examVersionId} — a restart-safe, idempotent
 *       replay never mints a new identity for the same source content;
 *   <li>no random UUID generation for the migrated baseline.
 * </ul>
 *
 * <p>This is an Exam-Catalog-local convention — it does not invent a platform-wide ID scheme.
 */
public final class ExamCatalogIdentity {

  private static final String NAMESPACE = "kpss-os:exam-catalog:v1";

  private ExamCatalogIdentity() {}

  /** The deterministic {@code examDefinitionId} for a stable exam-family code (e.g. {@code "kpss"}). */
  public static UUID examDefinitionId(String examCode) {
    requireNonBlank(examCode, "examCode");
    return deterministic(NAMESPACE + ":definition:" + examCode);
  }

  /** The deterministic {@code examVersionId} for one exam family's version marker. */
  public static UUID examVersionId(String examCode, String versionMarker) {
    requireNonBlank(examCode, "examCode");
    requireNonBlank(versionMarker, "versionMarker");
    return deterministic(NAMESPACE + ":definition:" + examCode + ":version:" + versionMarker);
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
