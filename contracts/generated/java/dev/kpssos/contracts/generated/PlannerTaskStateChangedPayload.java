/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `planner.task.state.changed` payload: the learner, the writer (`cause`), the COMPLETE state of one `tasks` row after the write (every column; `title` / `cancel_note` as T19 digests; an oversize topic key as `topicKeyOversize`; dates as T22 tokens), its `rowSha256`, and the recorded inputs. `cause` (`PlannerFactCause`) names the legacy writer whose statement wrote the row (T4); `title` = the T19 `TextDigest` of `tasks.title`; `cancelNote` = the `TextDigestOrNull` of `tasks.cancel_note` (`null` iff SQL NULL); `topicKeyOversize` = the `TextDigestOrNull` of a `topic_key` longer than 128 code points (T2), else `null`; `carryInput` (`PlannerTaskCarryInput`) is non-null only on the SOURCE-task fact of a carry (the row legacy marked `devredildi`) and `null` on the inserted child and on every `rest_day` fact (C19); `reconcileInput` (`PlannerTaskReconcileInput`) is non-null exactly on a `reconciled` fact. Legacy has no `tasks` delete writer, so there is no tombstone form. Schema-level couplings (`dependentSchemas`; every property is required, so each applies to every payload): (1) `topicKey` non-null => `topicKeyOversize` null; (2) `cause` other than `carryover` => `carryInput` null; (3) `cause` `reconciled` <=> `reconcileInput` non-null. The rule that only the carry SOURCE (never the inserted child) carries `carryInput` is a producer rule JSON Schema cannot see.
public final class PlannerTaskStateChangedPayload {
    // required — Owning learner (`tasks.user_id`). Equals the envelope `aggregateId`.
    private String userId;
    // required — The `tasks` row id (`tasks.id`).
    private String taskId;
    // required — `tasks.program_day_id` (the task's day).
    private String programDayId;
    // required
    private PlannerFactCause cause;
    // required, nullable — `tasks.subject_key` (TEXT, nullable; the closed `@kpss/curriculum` subject set by CHECK), raw: a string of 0-128 code points, or `null` when SQL NULL.
    private String subjectKey;
    // required, nullable — `tasks.topic_key` (TEXT, nullable), raw when it has at most 128 code points; `null` when the column is SQL NULL OR longer than 128 code points (then `topicKeyOversize` carries its digest). Exactly one of `topicKey` / `topicKeyOversize` is non-null when the column is non-null; both are `null` iff the column is SQL NULL.
    private String topicKey;
    // required
    private TextDigestOrNull topicKeyOversize;
    // required — `tasks.type` (VARCHAR(32)), RAW and OPEN: 0-32 code points. Documented values (description only): `konu_calisma`, `soru_cozumu`, `tekrar`, `deneme`, `deneme_analizi`, `yanlis_analizi`.
    private String type;
    // required
    private TextDigest title;
    // required, nullable — `tasks.target_questions` (SMALLINT, nullable). An integer in -32768..32767 (LegacySmallint), or `null` when the column is SQL NULL.
    private Long targetQuestions;
    // required — `tasks.status` (VARCHAR(32)), RAW and OPEN: 0-32 code points. Documented values (description only): `bekliyor`, `tamamlandi`, `devredildi`, `iptal`.
    private String status;
    // required, nullable — `tasks.carried_from_task_id` (UUID, nullable): the carry / rest-day source task, or `null`.
    private String carriedFromTaskId;
    // required — `tasks.carry_count` (SMALLINT NOT NULL), exact (a rest-day child has 0, C19).
    private long carryCount;
    // required — `tasks.sort_order` (SMALLINT NOT NULL), exact.
    private long sortOrder;
    // required, nullable — `tasks.completed_at` (TIMESTAMPTZ, nullable). A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
    private String completedAt;
    // required
    private TextDigestOrNull cancelNote;
    // required — `tasks.created_at` (TIMESTAMPTZ NOT NULL).
    private String createdAt;
    // required — `tasks.updated_at` (TIMESTAMPTZ NOT NULL).
    private String updatedAt;
    // required — `row_sha256` (T6): lowercase hex SHA-256 of the UTF-8 bytes of the canonical JSON (planner-api `events/canonical-json.ts` rules: object keys sorted recursively by UTF-16 code unit, arrays in order, ECMAScript `JSON.stringify` escaping, no whitespace) of this row's ROW STATE — every field of this payload except `cause`, `rowSha256`, `carryInput`, `reconcileInput`, with free text in its digest form. The same value is computed for the same legacy row from a baseline page (golden contracts/conformance/planner.row-digest.v1.golden.json; TS reference packages/contracts/src/planner-row-digest.ts; Java `PlannerRowDigest`, W8-D). The producer computes it; a consumer may recompute it.
    private String rowSha256;
    // required
    private PlannerTaskCarryInput carryInput;
    // required
    private PlannerTaskReconcileInput reconcileInput;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getTaskId() {
        return taskId;
    }

    public void setTaskId(String taskId) {
        this.taskId = taskId;
    }

    public String getProgramDayId() {
        return programDayId;
    }

    public void setProgramDayId(String programDayId) {
        this.programDayId = programDayId;
    }

    public PlannerFactCause getCause() {
        return cause;
    }

    public void setCause(PlannerFactCause cause) {
        this.cause = cause;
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

    public TextDigestOrNull getTopicKeyOversize() {
        return topicKeyOversize;
    }

    public void setTopicKeyOversize(TextDigestOrNull topicKeyOversize) {
        this.topicKeyOversize = topicKeyOversize;
    }

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public TextDigest getTitle() {
        return title;
    }

    public void setTitle(TextDigest title) {
        this.title = title;
    }

    public Long getTargetQuestions() {
        return targetQuestions;
    }

    public void setTargetQuestions(Long targetQuestions) {
        this.targetQuestions = targetQuestions;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public String getCarriedFromTaskId() {
        return carriedFromTaskId;
    }

    public void setCarriedFromTaskId(String carriedFromTaskId) {
        this.carriedFromTaskId = carriedFromTaskId;
    }

    public long getCarryCount() {
        return carryCount;
    }

    public void setCarryCount(long carryCount) {
        this.carryCount = carryCount;
    }

    public long getSortOrder() {
        return sortOrder;
    }

    public void setSortOrder(long sortOrder) {
        this.sortOrder = sortOrder;
    }

    public String getCompletedAt() {
        return completedAt;
    }

    public void setCompletedAt(String completedAt) {
        this.completedAt = completedAt;
    }

    public TextDigestOrNull getCancelNote() {
        return cancelNote;
    }

    public void setCancelNote(TextDigestOrNull cancelNote) {
        this.cancelNote = cancelNote;
    }

    public String getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(String createdAt) {
        this.createdAt = createdAt;
    }

    public String getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(String updatedAt) {
        this.updatedAt = updatedAt;
    }

    public String getRowSha256() {
        return rowSha256;
    }

    public void setRowSha256(String rowSha256) {
        this.rowSha256 = rowSha256;
    }

    public PlannerTaskCarryInput getCarryInput() {
        return carryInput;
    }

    public void setCarryInput(PlannerTaskCarryInput carryInput) {
        this.carryInput = carryInput;
    }

    public PlannerTaskReconcileInput getReconcileInput() {
        return reconcileInput;
    }

    public void setReconcileInput(PlannerTaskReconcileInput reconcileInput) {
        this.reconcileInput = reconcileInput;
    }
}
