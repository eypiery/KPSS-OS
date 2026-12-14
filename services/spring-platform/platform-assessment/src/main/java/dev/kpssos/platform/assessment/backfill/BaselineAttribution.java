package dev.kpssos.platform.assessment.backfill;

import java.util.Objects;
import java.util.UUID;
import java.util.function.UnaryOperator;

/**
 * Where historical results attach (WAVE9_EXECUTION_BRIEF §1 C6, §4 W9-H): {@code examVersionId = KPSS_V1.examVersionId}
 * and {@code preparationId = KPSS_V1.baselinePreparationId(userId)}. The composition root supplies both from {@code
 * preparation.BaselineTarget} (T12); this module never depends on the Preparation context.
 */
public record BaselineAttribution(UUID examVersionId, UnaryOperator<UUID> preparationIdOf) {

  public BaselineAttribution {
    Objects.requireNonNull(examVersionId, "examVersionId");
    Objects.requireNonNull(preparationIdOf, "preparationIdOf");
  }

  /** The deterministic baseline Preparation id of {@code userId}; fails closed on a missing answer. */
  public UUID preparationId(UUID userId) {
    UUID id = preparationIdOf.apply(Objects.requireNonNull(userId, "userId"));
    if (id == null) throw new IllegalStateException("no baseline preparation id for the user");
    return id;
  }
}
