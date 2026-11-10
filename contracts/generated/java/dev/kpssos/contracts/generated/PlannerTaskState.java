/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The projection-relevant authoritative state of ONE task of a program day. CLOSED (`additionalProperties: false`): deliberately NOT carried — `cancel_note`, `carried_from_task_id` (only the derived `carried` flag), `carry_count`, `completed_at`, `created_at`, `updated_at`, the owning user / day ids (the enclosing day carries them) and any other column.
public final class PlannerTaskState {
    // required — The `planner-api` `tasks` row id.
    private String taskId;
    // required — The task type (`tasks.type`).
    private PlannerTaskType type;
    // required — The task status (`tasks.status`).
    private PlannerTaskStatus status;
    // required — The task title (`tasks.title`), 1–200 characters (Unicode code points) — the ONLY free text this contract carries. The Planner refuses a NEW longer (or empty) title with a 400 at every entry point (append, import) before any write (W4-L D1); a title stored before this contract existed is truncated to its first 200 code points on the wire (the owner's row is unchanged; W4-L D5).
    private String title;
    // required, nullable — Canonical `@kpss/curriculum` subject key (`tasks.subject_key`), or `null` when the task has no subject. Curriculum membership is enforced by the planner DDL / application; this contract fixes only the bounded wire shape.
    private String subjectKey;
    // required, nullable — Canonical `@kpss/curriculum` topic key (`tasks.topic_key`), or `null` when the task has no topic.
    private String topicKey;
    // required, nullable — Target question count (`tasks.target_questions`, SMALLINT nullable, CHECK >= 0), or `null`.
    private Long targetQuestions;
    // required — `true` iff the task was carried over from an earlier day (`tasks.carried_from_task_id IS NOT NULL`). The source task id is not carried.
    private boolean carried;
    // required — Display order within the day (`tasks.sort_order`, SMALLINT).
    private long sortOrder;

    public String getTaskId() {
        return taskId;
    }

    public void setTaskId(String taskId) {
        this.taskId = taskId;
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

    public String getTopicKey() {
        return topicKey;
    }

    public void setTopicKey(String topicKey) {
        this.topicKey = topicKey;
    }

    public Long getTargetQuestions() {
        return targetQuestions;
    }

    public void setTargetQuestions(Long targetQuestions) {
        this.targetQuestions = targetQuestions;
    }

    public boolean getCarried() {
        return carried;
    }

    public void setCarried(boolean carried) {
        this.carried = carried;
    }

    public long getSortOrder() {
        return sortOrder;
    }

    public void setSortOrder(long sortOrder) {
        this.sortOrder = sortOrder;
    }
}
