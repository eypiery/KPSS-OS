package dev.kpssos.platform.app.planner;

import dev.kpssos.contracts.generated.GetMigratedBaselinePreparationResponse;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.planner.port.PlannerPreparationPort;
import dev.kpssos.platform.planner.port.PlannerPreparationScope;
import dev.kpssos.platform.preparation.BaselineTarget;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery;
import java.util.Objects;
import java.util.UUID;

/**
 * The composition-root {@link PlannerPreparationPort} (WAVE8_EXECUTION_BRIEF §2 T8, D-W8-3): in-process attribution over
 * {@link MigratedBaselinePreparationQuery#execute(UUID)} plus the injected {@link BaselineTarget} — and nothing else of
 * Preparation (no service, aggregate or repository; the selected pointer is never consulted; the key is never forwarded to
 * or accepted from planner-api, so the W3-F fence stays unedited).
 *
 * <ul>
 *   <li>a response for this learner -> {@link PlannerPreparationScope.Attributed} with the TARGET's pins: a {@code
 *       Resolved} answer already proves the persisted pins equal the target;
 *   <li>{@code NO_MIGRATED_BASELINE_PREPARATION} -> {@link PlannerPreparationScope.NoBaseline} (rejected {@code
 *       NO_BASELINE});
 *   <li>{@code MIGRATION_BASELINE_INTEGRITY_VIOLATION} -> {@link PlannerPreparationScope.IntegrityViolation} (rejected
 *       {@code INTEGRITY_VIOLATION});
 *   <li>any other exception propagates (fail closed); an answer naming another learner or a malformed id is an {@link
 *       IllegalStateException}.
 * </ul>
 *
 * Spring-free: W8-K's parity CLI may build it by constructor.
 */
public final class MigratedPreparationPlannerAdapter implements PlannerPreparationPort {

  /** The bounded reason class of an integrity violation (never a value from the record). */
  static final String INTEGRITY_REASON = "MIGRATION_BASELINE_INTEGRITY_VIOLATION";

  private final MigratedBaselinePreparationQuery query;
  private final BaselineTarget target;

  public MigratedPreparationPlannerAdapter(MigratedBaselinePreparationQuery query, BaselineTarget target) {
    this.query = Objects.requireNonNull(query, "query");
    this.target = Objects.requireNonNull(target, "target");
  }

  @Override
  public PlannerPreparationScope scopeOf(UUID userId) {
    Objects.requireNonNull(userId, "userId");
    GetMigratedBaselinePreparationResponse response;
    try {
      response = query.execute(userId);
    } catch (PlatformException failure) {
      return classify(failure);
    }
    if (response == null || !userId.toString().equals(response.getUserId())) {
      throw new IllegalStateException("the migrated baseline answer names another learner");
    }
    try {
      return new PlannerPreparationScope.Attributed(UUID.fromString(response.getPreparationId()), target.curriculumVersionId(), target.examVersionId());
    } catch (IllegalArgumentException | NullPointerException malformed) {
      throw new IllegalStateException("the migrated baseline answer carries a malformed preparation id", malformed);
    }
  }

  /** Maps the query's two typed failures; any other failure is rethrown unchanged. */
  static PlannerPreparationScope classify(PlatformException failure) {
    if (MigratedBaselinePreparationQuery.NO_MIGRATED_BASELINE_PREPARATION.equals(failure.code())) {
      return new PlannerPreparationScope.NoBaseline();
    }
    if (MigratedBaselinePreparationQuery.MIGRATION_BASELINE_INTEGRITY_VIOLATION.equals(failure.code())) {
      return new PlannerPreparationScope.IntegrityViolation(INTEGRITY_REASON);
    }
    throw failure;
  }
}
