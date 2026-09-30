package dev.kpssos.platform.preparation;

import java.util.UUID;

/**
 * The neutral, explicit migration input for the baseline Preparation (MIGRATION_ROADMAP §M13.4:
 * "pin ExamVersion(KPSS current) + CurriculumVersion(v1)"): which exam family and curriculum
 * version the legacy single-user model maps to, the two immutable versions to pin BY ID, and the
 * {@code migrated_from} provenance label.
 *
 * <h2>Why these ids are literals, not looked up</h2>
 *
 * Preparation never queries Exam Catalog or Curriculum Registry and never depends on their code
 * (§M13 / §M28). The two pinned ids are therefore an explicit configuration artifact — the same
 * "documented cross-context id convention" already used between W3-B and W3-C — pinned here as
 * golden literals. Drift is caught mechanically by a composition-root test in {@code
 * platform-app}, the only module allowed to see all three contexts: it asserts these literals
 * equal what Exam Catalog and Curriculum Registry actually derive for the KPSS baseline.
 *
 * @param examCode the stable exam family code the tuple is keyed on (an identity input only)
 * @param curriculumVersionLabel the curriculum version label the tuple is keyed on ("v1")
 * @param examVersionId the pinned ExamVersion id — ID-only, never a foreign key
 * @param curriculumVersionId the pinned CurriculumVersion id — ID-only, never a foreign key
 * @param migratedFrom the {@code migrated_from} provenance value; also the checkpoint run key
 */
public record BaselineTarget(
    String examCode, String curriculumVersionLabel, UUID examVersionId, UUID curriculumVersionId, String migratedFrom) {

  /** The accepted canonical provenance value (§M13.4 {@code migrated_from = 'kpss-single-user-v1'}). */
  public static final String KPSS_SINGLE_USER_V1 = "kpss-single-user-v1";

  /**
   * The current KPSS baseline: ExamVersion {@code kpss}/1.0 (W3-C) and CurriculumVersion 1.0
   * (W3-B) — the "v1" of §M13.4.
   */
  public static final BaselineTarget KPSS_V1 =
      new BaselineTarget(
          "kpss",
          "v1",
          UUID.fromString("c82f749e-1497-3b9b-b450-a541160f4f3f"),
          UUID.fromString("eca4be84-ec50-3637-b097-af5146bcec10"),
          KPSS_SINGLE_USER_V1);

  public BaselineTarget {
    if (examCode == null || examCode.isBlank()) throw new IllegalArgumentException("examCode must not be blank");
    if (curriculumVersionLabel == null || curriculumVersionLabel.isBlank()) {
      throw new IllegalArgumentException("curriculumVersionLabel must not be blank");
    }
    if (examVersionId == null) throw new IllegalArgumentException("examVersionId is required");
    if (curriculumVersionId == null) throw new IllegalArgumentException("curriculumVersionId is required");
    // also used as the event correlationId, which must be a strict LineageId
    if (migratedFrom == null || !migratedFrom.matches("^[A-Za-z0-9_-]{1,64}$")) {
      throw new IllegalArgumentException("migratedFrom must match ^[A-Za-z0-9_-]{1,64}$");
    }
  }

  /** The deterministic baseline {@code preparation_id} for one learner under this target. */
  public UUID baselinePreparationId(UUID userId) {
    return PreparationIdentity.baselinePreparationId(userId, examCode, curriculumVersionLabel);
  }
}
