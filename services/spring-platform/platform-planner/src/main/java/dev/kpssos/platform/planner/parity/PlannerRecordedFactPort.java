package dev.kpssos.platform.planner.parity;

import dev.kpssos.platform.planner.port.PlannerLegacyValues;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * W8-K — the recorded {@code planner.task.state.changed} v1 facts of one learner, as check 5 (decision replay) of the §M33
 * Planner reconciliation reads them (WAVE8_EXECUTION_BRIEF §2 T4 / T10, §4 W8-K). Each fact carries the full post-write
 * row state plus the inputs legacy really used: {@code carryInput} on the source-task fact of a carry, {@code
 * reconcileInput.progressTotal} on a {@code reconciled} fact, {@code null} for both otherwise (incl. {@code rest_day}).
 * Implemented in the composition root (W8-K {@code app.planner.parity}, a read-only reader of the local event backbone);
 * tests use fakes. Read-only; a transport or shape failure is an exception, never an empty list (fail closed).
 */
public interface PlannerRecordedFactPort {

  /**
   * Every recorded task fact of the learner, in ascending stream position.
   *
   * @param userId the learner (the facts' {@code aggregateId})
   */
  List<RecordedTaskFact> taskFactsOf(UUID userId);

  /** The T4 {@code carryInput} of a carry's source-task fact. */
  record CarryInput(long completedQuestions, int carryCountBefore, Integer targetQuestionsBefore) {}

  /**
   * One recorded task fact: the envelope's position and correlation, the fact cause, the post-write row columns check 5
   * needs, and the recorded inputs.
   *
   * @param streamPosition the fact's {@code aggregateVersion} on the learner's {@code planner_fact_stream} (>= 1)
   * @param correlationId the write's correlation id (every fact of one legacy write shares it)
   * @param cause the T4 cause ({@code PlannerFactCause} wire value)
   * @param carryInput non-null only on a carry's source-task fact
   * @param progressTotal {@code reconcileInput.progressTotal}; non-null only on a {@code reconciled} fact
   */
  record RecordedTaskFact(
      long streamPosition,
      String correlationId,
      String cause,
      UUID taskId,
      UUID programDayId,
      UUID carriedFromTaskId,
      String type,
      String status,
      Integer targetQuestions,
      int carryCount,
      String completedAt,
      CarryInput carryInput,
      Long progressTotal) {

    public RecordedTaskFact {
      if (streamPosition < 1) {
        throw new IllegalArgumentException("a fact's stream position starts at 1");
      }
      Objects.requireNonNull(correlationId, "correlationId");
      Objects.requireNonNull(cause, "cause");
      Objects.requireNonNull(taskId, "taskId");
      Objects.requireNonNull(programDayId, "programDayId");
      PlannerLegacyValues.requireCode(type, PlannerLegacyValues.MAX_CODE_CODE_POINTS, "type");
      PlannerLegacyValues.requireCode(status, PlannerLegacyValues.MAX_CODE_CODE_POINTS, "status");
      PlannerLegacyValues.optionalSmallint(targetQuestions, "targetQuestions");
      PlannerLegacyValues.requireSmallint(carryCount, "carryCount");
      PlannerLegacyValues.optionalTimestampToken(completedAt, "completedAt");
    }
  }
}
