package dev.kpssos.platform.learning.domain.scope;

import java.util.Objects;
import java.util.UUID;

/**
 * W7-D2 — the attribution of one learner's evidence and topic-level Preparation progress (WAVE7_EXECUTION_BRIEF §2 T8).
 * {@link Attribute} carries the exact migrated baseline Preparation and its pins; {@link Park} and {@link Quarantine}
 * import nothing for the learner and record the rejection reason.
 */
public sealed interface AttributionDecision
    permits AttributionDecision.Attribute, AttributionDecision.Park, AttributionDecision.Quarantine {

  /** Attribute every evidence and {@code preparation_progress} row of the learner to this baseline Preparation. */
  record Attribute(UUID preparationId, UUID curriculumVersionId, UUID examVersionId) implements AttributionDecision {
    public Attribute {
      Objects.requireNonNull(preparationId, "preparationId");
      Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
      Objects.requireNonNull(examVersionId, "examVersionId");
    }
  }

  /** The learner has no migrated baseline Preparation: parked, counted, re-tried after a later baseline migration. */
  record Park(AttributionRejection reason) implements AttributionDecision {
    public Park {
      if (reason != AttributionRejection.NO_BASELINE) throw new IllegalArgumentException("a park is NO_BASELINE");
    }
  }

  /** The baseline record is inconsistent: quarantined with its bounded reason token. */
  record Quarantine(AttributionRejection reason, String reasonClass) implements AttributionDecision {
    public Quarantine {
      if (reason != AttributionRejection.INTEGRITY_VIOLATION) {
        throw new IllegalArgumentException("a quarantine is INTEGRITY_VIOLATION");
      }
      Objects.requireNonNull(reasonClass, "reasonClass");
    }
  }
}
