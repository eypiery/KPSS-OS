/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `planner.program-day.state.changed` payload: the learner, the writer (`cause`) and the COMPLETE state of one `program_days` row after the write (every column; `note` / `editNote` = the T19 `TextDigestOrNull` of `program_days.note` / `edit_note`, `null` iff SQL NULL; dates as T22 tokens), plus its `rowSha256`. `cause` (`PlannerFactCause`) names the legacy writer whose statement wrote the row (T4). Legacy has no `program_days` delete writer, so there is no tombstone form.
public final class PlannerProgramDayStateChangedPayload {
    // required — Owning learner (`program_days.user_id`). Equals the envelope `aggregateId`.
    private String userId;
    // required — The `program_days` row id (`program_days.id`).
    private String programDayId;
    // required
    private PlannerFactCause cause;
    // required — `program_days.date` (DATE NOT NULL), as LegacyDate (`UNREPRESENTABLE` for BC, a five-digit year or +/-infinity).
    private String dayDate;
    // required — `program_days.day_number` (SMALLINT), exact. The legacy 1..82 CHECK is NOT assumed (C4; the T2 mirror has no such CHECK).
    private long dayNumber;
    // required — `program_days.phase` (VARCHAR(32)), RAW and OPEN: 0-32 code points. Documented values (description only, never enforced): `temel`, `gelisim`, `deneme`, `taper`, `sinav`.
    private String phase;
    // required — `program_days.is_buffer`.
    private boolean isBuffer;
    // required — `program_days.is_exam_day`.
    private boolean isExamDay;
    // required — `program_days.is_rest_day` (no legacy writer ever resets it, T11).
    private boolean isRestDay;
    // required
    private TextDigestOrNull note;
    // required
    private TextDigestOrNull editNote;
    // required, nullable — `program_days.edited_at` (TIMESTAMPTZ, nullable). A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
    private String editedAt;
    // required, nullable — `program_days.closed_at` (TIMESTAMPTZ, nullable): non-null iff the day is sealed (T7). A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
    private String closedAt;
    // required — `program_days.created_at` (TIMESTAMPTZ NOT NULL).
    private String createdAt;
    // required — `program_days.updated_at` (TIMESTAMPTZ NOT NULL).
    private String updatedAt;
    // required — `row_sha256` (T6): lowercase hex SHA-256 of the UTF-8 bytes of the canonical JSON (planner-api `events/canonical-json.ts` rules: object keys sorted recursively by UTF-16 code unit, arrays in order, ECMAScript `JSON.stringify` escaping, no whitespace) of this row's ROW STATE — every field of this payload except `cause`, `rowSha256`, with free text in its digest form. The same value is computed for the same legacy row from a baseline page (golden contracts/conformance/planner.row-digest.v1.golden.json; TS reference packages/contracts/src/planner-row-digest.ts; Java `PlannerRowDigest`, W8-D). The producer computes it; a consumer may recompute it.
    private String rowSha256;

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

    public PlannerFactCause getCause() {
        return cause;
    }

    public void setCause(PlannerFactCause cause) {
        this.cause = cause;
    }

    public String getDayDate() {
        return dayDate;
    }

    public void setDayDate(String dayDate) {
        this.dayDate = dayDate;
    }

    public long getDayNumber() {
        return dayNumber;
    }

    public void setDayNumber(long dayNumber) {
        this.dayNumber = dayNumber;
    }

    public String getPhase() {
        return phase;
    }

    public void setPhase(String phase) {
        this.phase = phase;
    }

    public boolean getIsBuffer() {
        return isBuffer;
    }

    public void setIsBuffer(boolean isBuffer) {
        this.isBuffer = isBuffer;
    }

    public boolean getIsExamDay() {
        return isExamDay;
    }

    public void setIsExamDay(boolean isExamDay) {
        this.isExamDay = isExamDay;
    }

    public boolean getIsRestDay() {
        return isRestDay;
    }

    public void setIsRestDay(boolean isRestDay) {
        this.isRestDay = isRestDay;
    }

    public TextDigestOrNull getNote() {
        return note;
    }

    public void setNote(TextDigestOrNull note) {
        this.note = note;
    }

    public TextDigestOrNull getEditNote() {
        return editNote;
    }

    public void setEditNote(TextDigestOrNull editNote) {
        this.editNote = editNote;
    }

    public String getEditedAt() {
        return editedAt;
    }

    public void setEditedAt(String editedAt) {
        this.editedAt = editedAt;
    }

    public String getClosedAt() {
        return closedAt;
    }

    public void setClosedAt(String closedAt) {
        this.closedAt = closedAt;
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
