/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// ONE page: rows of exactly one table at watermark W.
public final class KeGetAuthoringSnapshotResponse {
    // required — The snapshot watermark W (`0` when Core has emitted no fact yet). Identical on every page of one snapshot.
    private long watermark;
    // required
    private KeAuthoringTable table;
    // required — The 0-based index, within the table's full ordered row list at W, of this page's first row — the restart checkpoint.
    private long tableRowOffset;
    // required — The rows of this page in key order. Empty only for a table that has no row at W (every table is emitted at least once, so the importer can assert it saw all 32).
    private java.util.List<Object> rows;
    // required, nullable — The continuation token, or `null` on the LAST page of the snapshot (the last page of `profile_role_assignment`).
    private String nextCursor;

    public long getWatermark() {
        return watermark;
    }

    public void setWatermark(long watermark) {
        this.watermark = watermark;
    }

    public KeAuthoringTable getTable() {
        return table;
    }

    public void setTable(KeAuthoringTable table) {
        this.table = table;
    }

    public long getTableRowOffset() {
        return tableRowOffset;
    }

    public void setTableRowOffset(long tableRowOffset) {
        this.tableRowOffset = tableRowOffset;
    }

    public java.util.List<Object> getRows() {
        return rows;
    }

    public void setRows(java.util.List<Object> rows) {
        this.rows = rows;
    }

    public String getNextCursor() {
        return nextCursor;
    }

    public void setNextCursor(String nextCursor) {
        this.nextCursor = nextCursor;
    }
}
