/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// `SNAPSHOT_STALE` — the source can no longer serve watermark W consistently (the snapshot transaction ended or the export directory belongs to another W): restart from the first page. `INVALID_CURSOR` — the cursor is malformed, was issued for another watermark, or was sent without a watermark.
public enum KeAuthoringSnapshotFailureCode {
    SNAPSHOTSTALE("SNAPSHOT_STALE"),
    INVALIDCURSOR("INVALID_CURSOR");

    private final String wireValue;

    KeAuthoringSnapshotFailureCode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeAuthoringSnapshotFailureCode fromWire(String value) {
        for (KeAuthoringSnapshotFailureCode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeAuthoringSnapshotFailureCode wire value: " + value);
    }
}
