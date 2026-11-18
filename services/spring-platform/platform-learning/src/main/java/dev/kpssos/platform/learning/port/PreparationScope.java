package dev.kpssos.platform.learning.port;

import java.util.Objects;
import java.util.UUID;

/**
 * The migrated baseline Preparation a learner's evidence and topic progress are attributed to (WAVE7_EXECUTION_BRIEF
 * §2 T8). In-process attribution only: the key is never forwarded to or accepted from progress-api, and the selected
 * pointer is never consulted. Global learner knowledge and global SR state carry no Preparation key at all.
 */
public sealed interface PreparationScope permits PreparationScope.Attributed, PreparationScope.NoBaseline, PreparationScope.IntegrityViolation {

  /**
   * A {@code Resolved} migrated baseline Preparation. Its pins come from the injected {@code BaselineTarget}, which a
   * {@code Resolved} answer already proves equal to the persisted ones (C14).
   */
  record Attributed(UUID preparationId, UUID curriculumVersionId, UUID examVersionId) implements PreparationScope {
    public Attributed {
      Objects.requireNonNull(preparationId, "preparationId");
      Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
      Objects.requireNonNull(examVersionId, "examVersionId");
    }
  }

  /** No migrated baseline Preparation ({@code NO_MIGRATED_BASELINE_PREPARATION}): the learner is parked, never guessed. */
  record NoBaseline() implements PreparationScope {}

  /**
   * The baseline record is inconsistent ({@code MIGRATION_BASELINE_INTEGRITY_VIOLATION}): the learner is quarantined.
   *
   * @param reasonClass a bounded reason token (never a value from the record)
   */
  record IntegrityViolation(String reasonClass) implements PreparationScope {
    public IntegrityViolation {
      Objects.requireNonNull(reasonClass, "reasonClass");
      if (reasonClass.isBlank() || reasonClass.length() > 64) {
        throw new IllegalArgumentException("reasonClass must be a short non-blank token");
      }
    }
  }
}
