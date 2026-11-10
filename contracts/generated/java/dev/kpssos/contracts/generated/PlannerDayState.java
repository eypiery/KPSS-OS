/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The COMPLETE projection-relevant authoritative state of ONE program day of a learner AFTER a committed write: the day fields plus ALL of its tasks. It is the `planner.day.changed` payload and, unchanged, one `planner.getDaySnapshot` day. CLOSED (`additionalProperties: false`): deliberately NOT carried — the day `note`, `edited_at`, `edit_note`, `closed_at` (only the derived `closed` flag), `created_at`, `updated_at`, any other column and any Preparation data.
public final class PlannerDayState {
    // required — Owning learner (`program_days.user_id`). Equals the envelope `aggregateId`; never changes for a given `programDayId`.
    private String userId;
    // required — The `planner-api` `program_days` row id.
    private String programDayId;
    // required — The calendar date of the program day (`program_days.date`); unique per learner.
    private String date;
    // required — The program day number (`program_days.day_number`, CHECK BETWEEN 1 AND 82).
    private long dayNumber;
    // required — The program phase (`program_days.phase`).
    private PlannerPhase phase;
    // required — `program_days.is_buffer`.
    private boolean isBuffer;
    // required — `program_days.is_rest_day`.
    private boolean isRestDay;
    // required — `program_days.is_exam_day`.
    private boolean isExamDay;
    // required — `true` iff the day is sealed (`program_days.closed_at IS NOT NULL`). The seal timestamp itself is not carried.
    private boolean closed;
    // required — ALL tasks of this day (an empty array when the day has none), ordered by `sortOrder` ascending, then `taskId` ascending. At most 100.
    private java.util.List<PlannerTaskState> tasks;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getProgramDayId() {
        return programDayId;
    }

    public void setProgramDayId(String programDayId) {
        this.programDayId = programDayId;
    }

    public String getDate() {
        return date;
    }

    public void setDate(String date) {
        this.date = date;
    }

    public long getDayNumber() {
        return dayNumber;
    }

    public void setDayNumber(long dayNumber) {
        this.dayNumber = dayNumber;
    }

    public PlannerPhase getPhase() {
        return phase;
    }

    public void setPhase(PlannerPhase phase) {
        this.phase = phase;
    }

    public boolean getIsBuffer() {
        return isBuffer;
    }

    public void setIsBuffer(boolean isBuffer) {
        this.isBuffer = isBuffer;
    }

    public boolean getIsRestDay() {
        return isRestDay;
    }

    public void setIsRestDay(boolean isRestDay) {
        this.isRestDay = isRestDay;
    }

    public boolean getIsExamDay() {
        return isExamDay;
    }

    public void setIsExamDay(boolean isExamDay) {
        this.isExamDay = isExamDay;
    }

    public boolean getClosed() {
        return closed;
    }

    public void setClosed(boolean closed) {
        this.closed = closed;
    }

    public java.util.List<PlannerTaskState> getTasks() {
        return tasks;
    }

    public void setTasks(java.util.List<PlannerTaskState> tasks) {
        this.tasks = tasks;
    }
}
