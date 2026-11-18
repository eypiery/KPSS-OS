/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One `tasks` row: every column in its T22 type, free text raw plus digest, the topic key in its T2 / T19 form, and the row's `rowSha256`. `titleDigest` (`TextDigest`) and `cancelNoteDigest` (`TextDigestOrNull`, `null` iff `cancelNote` is `null`) are the T19 digests of `title` / `cancelNote`: exactly the values the facts carry as `title` / `cancelNote`. `topicKeyOversize` (`TextDigestOrNull`) is the digest of a `topic_key` longer than 128 code points (then `topicKey` is `null`), else `null`.
public final class PlannerBaselineTask {
    // required — `tasks.id`.
    private String taskId;
    // required — `tasks.program_day_id`.
    private String programDayId;
    // required, nullable — `tasks.subject_key`, raw (0-128 code points), or `null`.
    private String subjectKey;
    // required, nullable — `tasks.topic_key` raw when at most 128 code points; `null` when SQL NULL or longer (then `topicKeyOversize`). The same T2 / T19 form as the fact: the mirror never stores an oversize raw key.
    private String topicKey;
    // required
    private TextDigestOrNull topicKeyOversize;
    // required — `tasks.type`, raw and open (0-32 code points).
    private String type;
    // required — `tasks.title` (TEXT NOT NULL), RAW.
    private String title;
    // required
    private TextDigest titleDigest;
    // required, nullable — `tasks.target_questions`. An integer in -32768..32767 (LegacySmallint), or `null` when the column is SQL NULL.
    private Long targetQuestions;
    // required — `tasks.status`, raw and open (0-32 code points).
    private String status;
    // required, nullable — `tasks.carried_from_task_id`, or `null`.
    private String carriedFromTaskId;
    // required — `tasks.carry_count`, exact.
    private long carryCount;
    // required — `tasks.sort_order`, exact.
    private long sortOrder;
    // required, nullable — `tasks.completed_at`. A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
    private String completedAt;
    // required, nullable — `tasks.cancel_note`, RAW (the response is not an outbox envelope), or `null` when SQL NULL.
    private String cancelNote;
    // required
    private TextDigestOrNull cancelNoteDigest;
    // required — `tasks.created_at`.
    private String createdAt;
    // required — `tasks.updated_at`.
    private String updatedAt;
    // required — The row's `row_sha256` (T6): the SAME value a `planner.task.state.changed` fact of the same legacy row carries, computed over the row state `{userId: <the learner>, taskId, programDayId, subjectKey, topicKey, topicKeyOversize, type, title: titleDigest, targetQuestions, status, carriedFromTaskId, carryCount, sortOrder, completedAt, cancelNote: cancelNoteDigest, createdAt, updatedAt}`.
    private String rowSha256;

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

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public TextDigest getTitleDigest() {
        return titleDigest;
    }

    public void setTitleDigest(TextDigest titleDigest) {
        this.titleDigest = titleDigest;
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

    public String getCancelNote() {
        return cancelNote;
    }

    public void setCancelNote(String cancelNote) {
        this.cancelNote = cancelNote;
    }

    public TextDigestOrNull getCancelNoteDigest() {
        return cancelNoteDigest;
    }

    public void setCancelNoteDigest(TextDigestOrNull cancelNoteDigest) {
        this.cancelNoteDigest = cancelNoteDigest;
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
}
