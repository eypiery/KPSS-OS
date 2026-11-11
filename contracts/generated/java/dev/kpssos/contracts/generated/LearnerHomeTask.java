/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One task of today's program day (dashboard `DashboardTask`).
public final class LearnerHomeTask {
    // required — The Planner task id.
    private String id;
    // required — The task title, 1–200 characters (Unicode code points; the `planner.day.changed` bound).
    private String title;
    // required — The task type.
    private PlannerTaskType type;
    // required — The task status.
    private PlannerTaskStatus status;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public PlannerTaskType getType() {
        return type;
    }

    public void setType(PlannerTaskType type) {
        this.type = type;
    }

    public PlannerTaskStatus getStatus() {
        return status;
    }

    public void setStatus(PlannerTaskStatus status) {
        this.status = status;
    }
}
