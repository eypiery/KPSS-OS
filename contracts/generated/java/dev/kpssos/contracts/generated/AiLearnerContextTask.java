/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One task of today's program day. The title is the ONLY free text of this contract.
public final class AiLearnerContextTask {
    // required — The task title (1–200 code points).
    private String title;
    // required, nullable — The task's curriculum subject key (the consumer renders the subject name), or `null`.
    private String subjectKey;
    // required — The task status — exactly the `PlannerTaskStatus` set (`planner.day.changed` v1); the consumer derives `isCompleted` as `status = 'tamamlandi'`.
    private String status;

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getSubjectKey() {
        return subjectKey;
    }

    public void setSubjectKey(String subjectKey) {
        this.subjectKey = subjectKey;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }
}
