package dev.kpssos.platform.learning.domain.scope;

import dev.kpssos.platform.learning.port.PreparationScope;
import java.util.Objects;

/**
 * W7-D2 — attribution in-process, never by key forwarding (WAVE7_EXECUTION_BRIEF §2 T8, D-W7-25).
 *
 * <p>The only input is the learner's {@link PreparationScope} as {@code MigratedPreparationPort} answers it (the migrated
 * baseline Preparation, never the selected pointer):
 *
 * <ul>
 *   <li>{@code Attributed} → {@link AttributionDecision.Attribute} with exactly that baseline id and pins;
 *   <li>{@code NoBaseline} → {@link AttributionDecision.Park} ({@code NO_BASELINE}): nothing imported, counted;
 *   <li>{@code IntegrityViolation} → {@link AttributionDecision.Quarantine} ({@code INTEGRITY_VIOLATION}) with the
 *       bounded reason token.
 * </ul>
 *
 * <p>Attribution applies to evidence and topic-level {@code preparation_progress} only: global learner knowledge and
 * global SR state are keyed {@code (user, concept)} and carry no Preparation key by type. A {@code null} scope is a
 * caller bug and fails closed.
 */
public final class AttributionPolicy {

  public AttributionDecision decide(PreparationScope scope) {
    Objects.requireNonNull(scope, "scope");
    return switch (scope) {
      case PreparationScope.Attributed a ->
          new AttributionDecision.Attribute(a.preparationId(), a.curriculumVersionId(), a.examVersionId());
      case PreparationScope.NoBaseline n -> new AttributionDecision.Park(AttributionRejection.NO_BASELINE);
      case PreparationScope.IntegrityViolation v ->
          new AttributionDecision.Quarantine(AttributionRejection.INTEGRITY_VIOLATION, v.reasonClass());
    };
  }
}
