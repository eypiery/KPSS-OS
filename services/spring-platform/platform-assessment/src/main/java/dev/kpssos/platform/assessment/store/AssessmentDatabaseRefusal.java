package dev.kpssos.platform.assessment.store;

import dev.kpssos.platform.assessment.AssessmentSchema;
import java.sql.SQLException;
import java.util.Optional;

/**
 * The database-enforced Assessment invariants (V021 §6), as typed refusals a store can map a failed statement to. The
 * triggers raise these SQLSTATEs for every role, the schema owner included, so a store never has to re-check them in
 * Java to be safe — it only has to translate them.
 */
public enum AssessmentDatabaseRefusal {
  /** An UPDATE / DELETE / TRUNCATE of an immutable row, a DELETE of an attempt, or a change of a frozen attempt column. */
  IMMUTABLE(AssessmentSchema.SQLSTATE_IMMUTABLE),
  /** An answer write once the attempt is SUBMITTED, or any change to a SUBMITTED attempt. */
  ATTEMPT_CLOSED(AssessmentSchema.SQLSTATE_ATTEMPT_CLOSED),
  /** An UPDATE / DELETE of a SPRING_ATTEMPT result or of its sections. */
  ATTEMPT_RESULT_IMMUTABLE(AssessmentSchema.SQLSTATE_ATTEMPT_RESULT_IMMUTABLE),
  /** A topic row on a result that is not MIGRATION_BASELINE. */
  TOPIC_BASELINE_ONLY(AssessmentSchema.SQLSTATE_TOPIC_BASELINE_ONLY);

  /** {@value AssessmentSchema#SQLSTATE_ATTEMPT_RESULT_IMMUTABLE}, for documentation references. */
  public static final String ATTEMPT_RESULT_IMMUTABLE_STATE = AssessmentSchema.SQLSTATE_ATTEMPT_RESULT_IMMUTABLE;

  private final String sqlState;

  AssessmentDatabaseRefusal(String sqlState) {
    this.sqlState = sqlState;
  }

  public String sqlState() {
    return sqlState;
  }

  /** The refusal raised somewhere in {@code failure}'s cause chain, if it is one of the V021 invariants. */
  public static Optional<AssessmentDatabaseRefusal> of(Throwable failure) {
    for (Throwable t = failure; t != null; t = t.getCause()) {
      if (t instanceof SQLException sql && sql.getSQLState() != null) {
        for (AssessmentDatabaseRefusal refusal : values()) {
          if (refusal.sqlState.equals(sql.getSQLState())) {
            return Optional.of(refusal);
          }
        }
        return Optional.empty();
      }
    }
    return Optional.empty();
  }
}
