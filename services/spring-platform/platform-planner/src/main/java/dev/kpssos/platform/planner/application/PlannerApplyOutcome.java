package dev.kpssos.platform.planner.application;

import dev.kpssos.platform.planner.store.PlannerShadowCursorStore.IncidentKind;
import dev.kpssos.platform.planner.store.SealedDayStore.SealOrigin;
import java.util.List;
import java.util.Objects;

/**
 * W8-F — the outcome of applying ONE {@code learner_planner_facts} fact (WAVE8_EXECUTION_BRIEF §4 W8-F). {@link Applied}
 * says what the full-state upsert also wrote (a T7 sealed record, a post-seal row, a quarantine row); {@link Rejected}
 * is a typed incident (keys and codes only, never row values) whose writes the consumer rolls back to its savepoint
 * before halting the learner's stream.
 */
public sealed interface PlannerApplyOutcome permits PlannerApplyOutcome.Applied, PlannerApplyOutcome.Rejected {

  /**
   * The fact was applied.
   *
   * @param sealedRecord the seal origin of the T7 record this fact wrote, or {@code null} when it wrote none
   * @param postSealChange true iff this fact appended a {@code planner_post_seal_change} row (C7)
   * @param unmapped true iff this fact appended a {@code planner_unmapped} row (T9)
   */
  record Applied(SealOrigin sealedRecord, boolean postSealChange, boolean unmapped) implements PlannerApplyOutcome {
    public Applied {
      if (sealedRecord != null && postSealChange) {
        throw new IllegalArgumentException("a fact either writes the day's first sealed record or a post-seal row, never both");
      }
    }
  }

  /**
   * The fact could not be applied: a typed incident.
   *
   * @param kind the V020 incident kind
   * @param detail a fixed explanation (no row values)
   * @param refs the legacy keys involved (ids), at most 200
   */
  record Rejected(IncidentKind kind, String detail, List<String> refs) implements PlannerApplyOutcome {
    public Rejected {
      Objects.requireNonNull(kind, "kind");
      Objects.requireNonNull(detail, "detail");
      refs = List.copyOf(Objects.requireNonNull(refs, "refs"));
    }
  }
}
