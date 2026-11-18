package dev.kpssos.platform.app.learning;

import dev.kpssos.contracts.generated.GetMigratedBaselinePreparationResponse;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.learning.port.MigratedPreparationPort;
import dev.kpssos.platform.learning.port.PreparationScope;
import dev.kpssos.platform.preparation.BaselineTarget;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery;
import java.util.Objects;
import java.util.UUID;

/**
 * The composition-root {@link MigratedPreparationPort} (WAVE7_EXECUTION_BRIEF §2 T8, C14, D-W7-25): in-process
 * attribution over {@link MigratedBaselinePreparationQuery#execute(UUID)} plus the injected {@link BaselineTarget} — and
 * nothing else of Preparation (no {@code PreparationService}, {@code Preparation} or {@code PreparationRepository}; the
 * selected pointer is never consulted).
 *
 * <ul>
 *   <li>a response -> {@link PreparationScope.Attributed} with the TARGET's pins: a {@code Resolved} answer already proves
 *       the persisted pins equal the target ({@code matchesAcceptedBaseline});
 *   <li>{@code NO_MIGRATED_BASELINE_PREPARATION} -> {@link PreparationScope.NoBaseline} (the learner is parked);
 *   <li>{@code MIGRATION_BASELINE_INTEGRITY_VIOLATION} -> {@link PreparationScope.IntegrityViolation} (quarantined);
 *   <li>any other exception propagates (fail closed).
 * </ul>
 *
 * Spring-free: W7-K's parity CLI may build it by constructor.
 */
public final class MigratedPreparationAdapter implements MigratedPreparationPort {

  /** The bounded reason class of an integrity violation (never a value from the record). */
  static final String INTEGRITY_REASON = "MIGRATION_BASELINE_INTEGRITY_VIOLATION";

  private final MigratedBaselinePreparationQuery query;
  private final BaselineTarget target;

  public MigratedPreparationAdapter(MigratedBaselinePreparationQuery query, BaselineTarget target) {
    this.query = Objects.requireNonNull(query, "query");
    this.target = Objects.requireNonNull(target, "target");
  }

  @Override
  public PreparationScope scopeOf(UUID userId) {
    Objects.requireNonNull(userId, "userId");
    GetMigratedBaselinePreparationResponse response;
    try {
      response = query.execute(userId);
    } catch (PlatformException failure) {
      return classify(failure);
    }
    try {
      if (response == null || !userId.toString().equals(response.getUserId())) {
        throw new IllegalStateException("the migrated baseline answer names another learner");
      }
      return new PreparationScope.Attributed(UUID.fromString(response.getPreparationId()), target.curriculumVersionId(), target.examVersionId());
    } catch (IllegalArgumentException malformed) {
      throw new IllegalStateException("the migrated baseline answer carries a malformed preparation id", malformed);
    }
  }

  /** Maps the query's two typed failures; any other failure is rethrown unchanged. */
  static PreparationScope classify(PlatformException failure) {
    if (MigratedBaselinePreparationQuery.NO_MIGRATED_BASELINE_PREPARATION.equals(failure.code())) {
      return new PreparationScope.NoBaseline();
    }
    if (MigratedBaselinePreparationQuery.MIGRATION_BASELINE_INTEGRITY_VIOLATION.equals(failure.code())) {
      return new PreparationScope.IntegrityViolation(INTEGRITY_REASON);
    }
    throw failure;
  }
}
