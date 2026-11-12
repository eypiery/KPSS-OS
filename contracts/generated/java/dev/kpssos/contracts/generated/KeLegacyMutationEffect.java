/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One KE row written by the op.
public final class KeLegacyMutationEffect {
    // required
    private KeAuthoringTable table;
    // required — The row identity: the RFC 8785 canonical JSON of the object `{ <key column>: <value> }` over the table's key columns (`KE_AUTHORING_TABLE_KEY_COLUMNS`), values encoded as in the snapshot rows — e.g. `{"id":"00000000-0000-4000-8000-000000000001"}`.
    private String key;
    // required, nullable — sha256 (lowercase hex) of the RFC 8785 canonical JSON of the row AFTER the commit, encoded exactly like an authoring-snapshot row (every column, SQL NULL as `null`); `null` when the op deleted the row.
    private String postStateHash;

    public KeAuthoringTable getTable() {
        return table;
    }

    public void setTable(KeAuthoringTable table) {
        this.table = table;
    }

    public String getKey() {
        return key;
    }

    public void setKey(String key) {
        this.key = key;
    }

    public String getPostStateHash() {
        return postStateHash;
    }

    public void setPostStateHash(String postStateHash) {
        this.postStateHash = postStateHash;
    }
}
