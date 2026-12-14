package dev.kpssos.platform.assessment.application;

import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * The attempt's Preparation (D-W9-7): the caller's migrated baseline Preparation and the ExamVersion it pins. The
 * composition root implements it over Preparation's {@code MigratedBaselinePreparationQuery} and {@code
 * BaselineTarget.KPSS_V1} (T12); this module never names a Preparation class.
 */
public interface AttemptPreparationPort {

  /**
   * The baseline Preparation of {@code userId}, or empty when the learner has none (the attempt is then refused with
   * {@link AttemptFailure#PREPARATION_NOT_ESTABLISHED}). An inconsistent baseline is not "absent": the implementation
   * throws, so nothing is started (fail closed).
   */
  Optional<PreparationPin> baselinePreparation(UUID userId);

  /** The Preparation an attempt is attributed to and the ExamVersion it pins. */
  record PreparationPin(UUID preparationId, UUID examVersionId) {

    public PreparationPin {
      Objects.requireNonNull(preparationId, "preparationId");
      Objects.requireNonNull(examVersionId, "examVersionId");
    }
  }
}
