package dev.kpssos.platform.app.planner;

import dev.kpssos.platform.curriculum.learningmap.LegacyTopicReference;
import dev.kpssos.platform.curriculum.learningmap.LegacyTopicReferenceResolver;
import dev.kpssos.platform.planner.port.PlannerTopicResolution;
import dev.kpssos.platform.planner.port.PlannerTopicResolutionPort;
import java.util.Objects;
import java.util.UUID;

/**
 * The composition-root {@link PlannerTopicResolutionPort} (WAVE8_EXECUTION_BRIEF §2 T9): the C12 chain at the attributed
 * curriculum pin, through W7-H's committed {@link LegacyTopicReferenceResolver} (built only by {@code
 * LearningMapAssembly.legacyTopicReferenceResolver}; read-only). The Planner is topic-keyed (D-W8-13): no concept mapping,
 * no readiness, no Knowledge Engine catalog is consulted.
 *
 * <ul>
 *   <li>{@code RESOLVED_CANONICAL_KEY} / {@code RESOLVED_LEGACY_UUID} -> {@link PlannerTopicResolution.Outcome#RESOLVED}
 *       with the deterministic topic id;
 *   <li>{@code NOT_IN_VERSION} -> {@link PlannerTopicResolution.Outcome#NOT_IN_VERSION};
 *   <li>{@code UNKNOWN_REFERENCE} -> {@link PlannerTopicResolution.Outcome#UNKNOWN_KEY};
 *   <li>{@code SUBJECT_MISMATCH} (the key resolved, but the task's non-null subject key names a different subject than the
 *       topic's) -> {@link PlannerTopicResolution.Outcome#AMBIGUOUS}: the row names two different subjects, so it cannot
 *       be attributed to exactly one topic; quarantined, never guessed.
 * </ul>
 *
 * A task whose {@code subject_key} is SQL NULL is resolved by its topic key alone (the canonical index refuses to exist
 * when a key appears under two subjects, so the key alone is deterministic — the W7-H resolution). An unpublished pin
 * ({@link IllegalStateException}) or any other failure propagates (fail closed). Spring-free: W8-K may build it by
 * constructor.
 */
public final class CurriculumTopicResolutionAdapter implements PlannerTopicResolutionPort {

  private final LegacyTopicReferenceResolver resolver;

  public CurriculumTopicResolutionAdapter(LegacyTopicReferenceResolver resolver) {
    this.resolver = Objects.requireNonNull(resolver, "resolver");
  }

  @Override
  public PlannerTopicResolution resolve(UUID curriculumVersionId, String subjectKey, String topicKey) {
    if (curriculumVersionId == null) {
      throw new IllegalArgumentException("an explicit curriculumVersionId is required");
    }
    if (topicKey == null) {
      throw new IllegalArgumentException("a task without a topic key is never resolved");
    }
    LegacyTopicReference reference =
        subjectKey == null ? resolver.resolve(curriculumVersionId, topicKey) : resolver.resolve(curriculumVersionId, subjectKey, topicKey);
    return map(reference);
  }

  /** The exact outcome mapping (package-private for the mapping test). */
  static PlannerTopicResolution map(LegacyTopicReference reference) {
    Objects.requireNonNull(reference, "reference");
    return switch (reference.outcome()) {
      case RESOLVED_CANONICAL_KEY, RESOLVED_LEGACY_UUID -> PlannerTopicResolution.resolved(reference.curriculumTopicId());
      case NOT_IN_VERSION -> PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.NOT_IN_VERSION);
      case UNKNOWN_REFERENCE -> PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.UNKNOWN_KEY);
      case SUBJECT_MISMATCH -> PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.AMBIGUOUS);
      // a non-null topic key never yields NULL_REFERENCE; treat it as unknown rather than guess
      case NULL_REFERENCE -> PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.UNKNOWN_KEY);
    };
  }
}
