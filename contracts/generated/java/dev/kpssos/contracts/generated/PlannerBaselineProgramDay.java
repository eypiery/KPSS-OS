/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One `program_days` row: every column in its T22 type, free text raw plus digest, and the row's `rowSha256`. `noteDigest` / `editNoteDigest` are the T19 digests (`TextDigestOrNull`) of `note` / `editNote`, `null` iff the raw value is `null`: exactly the values the facts carry as `note` / `editNote`.
public final class PlannerBaselineProgramDay {
    // required — `program_days.id`.
    private String programDayId;
    // required — `program_days.date`, as LegacyDate.
    private String dayDate;
    // required — `program_days.day_number`, exact (no 1..82 assumption).
    private long dayNumber;
    // required — `program_days.phase`, raw and open (0-32 code points).
    private String phase;
    // required — `program_days.is_buffer`.
    private boolean isBuffer;
    // required — `program_days.is_exam_day`.
    private boolean isExamDay;
    // required — `program_days.is_rest_day`.
    private boolean isRestDay;
    // required, nullable — `program_days.note`, RAW (the response is not an outbox envelope), or `null` when SQL NULL.
    private String note;
    // required
    private TextDigestOrNull noteDigest;
    // required, nullable — `program_days.edit_note`, RAW (the response is not an outbox envelope), or `null` when SQL NULL.
    private String editNote;
    // required
    private TextDigestOrNull editNoteDigest;
    // required, nullable — `program_days.edited_at`. A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
    private String editedAt;
    // required, nullable — `program_days.closed_at`. A LegacyTimestamp (microsecond UTC text or `UNREPRESENTABLE`), or `null` when the column is SQL NULL.
    private String closedAt;
    // required — `program_days.created_at`.
    private String createdAt;
    // required — `program_days.updated_at`.
    private String updatedAt;
    // required — The row's `row_sha256` (T6): the SAME value a `planner.program-day.state.changed` fact of the same legacy row carries, computed over the row state `{userId: <the learner>, programDayId, dayDate, dayNumber, phase, isBuffer, isExamDay, isRestDay, note: noteDigest, editNote: editNoteDigest, editedAt, closedAt, createdAt, updatedAt}`.
    private String rowSha256;

    public String getProgramDayId() {
        return programDayId;
    }

    public void setProgramDayId(String programDayId) {
        this.programDayId = programDayId;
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

    public String getNote() {
        return note;
    }

    public void setNote(String note) {
        this.note = note;
    }

    public TextDigestOrNull getNoteDigest() {
        return noteDigest;
    }

    public void setNoteDigest(TextDigestOrNull noteDigest) {
        this.noteDigest = noteDigest;
    }

    public String getEditNote() {
        return editNote;
    }

    public void setEditNote(String editNote) {
        this.editNote = editNote;
    }

    public TextDigestOrNull getEditNoteDigest() {
        return editNoteDigest;
    }

    public void setEditNoteDigest(TextDigestOrNull editNoteDigest) {
        this.editNoteDigest = editNoteDigest;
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
