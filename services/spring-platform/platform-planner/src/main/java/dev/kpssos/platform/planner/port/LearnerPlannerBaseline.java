package dev.kpssos.platform.planner.port;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * One learner's legacy Planner state as served by {@code planner.get-planner-baseline} v1 (WAVE8_EXECUTION_BRIEF §2 T3 /
 * T6): every {@code program_days} and {@code tasks} row of the learner, plus both stream positions read in the SAME
 * {@code REPEATABLE READ READ ONLY} snapshot (0 when the learner has no row on a stream). The Spring shadow consumes ONLY
 * the {@code learner_planner_facts} stream (T4), so its cursor base is {@code plannerFactStreamPosition}; {@code
 * plannerStreamPosition} ({@code planner.day.changed}) is provenance. No Preparation key exists anywhere in it (T8).
 *
 * @param userId the learner
 * @param days every {@code program_days} row (producer order: date token, then id; consumers key by id)
 * @param tasks every {@code tasks} row (producer order: the task's day date, sort order, id — the T4 fact order)
 * @param plannerStreamPosition {@code planner_stream.last_sequence} (0 when absent)
 * @param plannerFactStreamPosition {@code planner_fact_stream.last_sequence} (0 when absent)
 */
public record LearnerPlannerBaseline(
    UUID userId, List<PlannerDayRow> days, List<PlannerTaskRow> tasks, long plannerStreamPosition, long plannerFactStreamPosition) {

  public LearnerPlannerBaseline {
    Objects.requireNonNull(userId, "userId");
    days = List.copyOf(Objects.requireNonNull(days, "days"));
    tasks = List.copyOf(Objects.requireNonNull(tasks, "tasks"));
    if (plannerStreamPosition < 0 || plannerFactStreamPosition < 0) {
      throw new IllegalArgumentException("a stream position is never negative");
    }
  }
}
