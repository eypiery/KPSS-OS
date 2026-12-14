package dev.kpssos.platform.planner.port;

import java.util.Objects;
import java.util.UUID;

/**
 * The migrated baseline Preparation a learner's Planner rows are attributed to (WAVE8_EXECUTION_BRIEF §2 T3 / T8; the
 * WAVE7 T3 shape copied, because the Planner context may not import {@code platform.learning}). In-process attribution
 * only: the key is never forwarded to or accepted from planner-api (the W3-F fence stays unedited), and the selected
 * pointer is never consulted.
 */
public sealed interface PlannerPreparationScope
    permits PlannerPreparationScope.Attributed, PlannerPreparationScope.NoBaseline, PlannerPreparationScope.IntegrityViolation {

  /**
   * A {@code Resolved} migrated baseline Preparation. Its pins come from the injected {@code BaselineTarget}, which a
   * {@code Resolved} answer already proves equal to the persisted ones.
   */
  record Attributed(UUID preparationId, UUID curriculumVersionId, UUID examVersionId) implements PlannerPreparationScope {
    public Attributed {
      Objects.requireNonNull(preparationId, "preparationId");
      Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
      Objects.requireNonNull(examVersionId, "examVersionId");
    }
  }

  /** No migrated baseline Preparation ({@code NO_MIGRATED_BASELINE_PREPARATION}): the learner is rejected, never guessed. */
  record NoBaseline() implements PlannerPreparationScope {}

  /**
   * The baseline record is inconsistent ({@code MIGRATION_BASELINE_INTEGRITY_VIOLATION}): the learner is rejected.
   *
   * @param reasonClass a bounded reason token (never a value from the record)
   */
  record IntegrityViolation(String reasonClass) implements PlannerPreparationScope {
    public IntegrityViolation {
      Objects.requireNonNull(reasonClass, "reasonClass");
      if (reasonClass.isBlank() || reasonClass.length() > 64) {
        throw new IllegalArgumentException("reasonClass must be a short non-blank token");
      }
    }
  }
}
