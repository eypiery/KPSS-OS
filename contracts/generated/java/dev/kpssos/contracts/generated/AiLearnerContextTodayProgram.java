/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Today's program day (legacy planner today read): `dayNumber` null, `isRestDay` false and no task when the learner has no program day dated `today`.
public final class AiLearnerContextTodayProgram {
    // required, nullable — The program day number, or `null` when there is no program day today.
    private Long dayNumber;
    // required — Whether today is a rest day (`false` when there is no program day).
    private boolean isRestDay;
    // required — Today's tasks in program order (`sort_order`).
    private java.util.List<AiLearnerContextTask> tasks;

    public Long getDayNumber() {
        return dayNumber;
    }

    public void setDayNumber(Long dayNumber) {
        this.dayNumber = dayNumber;
    }

    public boolean getIsRestDay() {
        return isRestDay;
    }

    public void setIsRestDay(boolean isRestDay) {
        this.isRestDay = isRestDay;
    }

    public java.util.List<AiLearnerContextTask> getTasks() {
        return tasks;
    }

    public void setTasks(java.util.List<AiLearnerContextTask> tasks) {
        this.tasks = tasks;
    }
}
