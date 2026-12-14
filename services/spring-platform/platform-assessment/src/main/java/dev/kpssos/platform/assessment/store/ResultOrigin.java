package dev.kpssos.platform.assessment.store;

/**
 * The two origins of an {@code assessment.assessment_result} row (V021 {@code chk_assessment_result_origin}). The wire
 * value is the stored text, exactly.
 *
 * <ul>
 *   <li>{@link #SPRING_ATTEMPT} — a graded Spring attempt: names its attempt and its scoring policy, immutable for every
 *       role (V021 {@code assessment_guard_result}, SQLSTATE {@value AssessmentDatabaseRefusal#ATTEMPT_RESULT_IMMUTABLE_STATE});
 *   <li>{@link #MIGRATION_BASELINE} — a historical exams-api deneme (id = legacy {@code exams.id}, D-W9-5): never has an
 *       attempt, always records {@code migrated_at} and the T7 legacy members, set-replaced per user by the backfill role.
 * </ul>
 */
public enum ResultOrigin {
  SPRING_ATTEMPT,
  MIGRATION_BASELINE;

  /** The stored text. */
  public String wire() {
    return name();
  }

  /** The origin of a stored value; any other text is a defect (fail closed). */
  public static ResultOrigin fromWire(String value) {
    for (ResultOrigin origin : values()) {
      if (origin.name().equals(value)) {
        return origin;
      }
    }
    throw new IllegalArgumentException("not a V021 result origin: " + value);
  }
}
