/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One learner's legacy Planner state: every `program_days` and `tasks` row RAW and both stream positions, read in the same snapshot. No Preparation key anywhere (T8).
public final class PlannerBaselineLearner {
    // required — The learner (`user_id`).
    private String userId;
    // required — `planner_stream.last_sequence` of the learner, read in the SAME snapshot as the rows (0 when absent): provenance of the `planner.day.changed` stream.
    private long plannerStreamPosition;
    // required — `planner_fact_stream.last_sequence` of the learner, read in the SAME snapshot as the rows (0 when absent): the Spring shadow's cursor base (snapshot@W + the `learner_planner_facts` tail with `aggregateVersion` > W = the current legacy state).
    private long plannerFactStreamPosition;
    // required — Every `program_days` row of the learner (producer order: `date`, then `id`; a consumer keys rows by id).
    private java.util.List<PlannerBaselineProgramDay> days;
    // required — Every `tasks` row of the learner (producer order: the task's day `date`, `sort_order`, `id`, the T4 fact order; a consumer keys rows by id).
    private java.util.List<PlannerBaselineTask> tasks;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public long getPlannerStreamPosition() {
        return plannerStreamPosition;
    }

    public void setPlannerStreamPosition(long plannerStreamPosition) {
        this.plannerStreamPosition = plannerStreamPosition;
    }

    public long getPlannerFactStreamPosition() {
        return plannerFactStreamPosition;
    }

    public void setPlannerFactStreamPosition(long plannerFactStreamPosition) {
        this.plannerFactStreamPosition = plannerFactStreamPosition;
    }

    public java.util.List<PlannerBaselineProgramDay> getDays() {
        return days;
    }

    public void setDays(java.util.List<PlannerBaselineProgramDay> days) {
        this.days = days;
    }

    public java.util.List<PlannerBaselineTask> getTasks() {
        return tasks;
    }

    public void setTasks(java.util.List<PlannerBaselineTask> tasks) {
        this.tasks = tasks;
    }
}
