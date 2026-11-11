/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `ready` branch of every tile: `status` is `ready` and `value` is present (its shape is the enclosing tile's `value`).
public final class LearnerHomeReadyTile {
    // required — Always `ready`.
    private String status;
    // required — The tile value (constrained by the enclosing tile).
    private Object value;

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public Object getValue() {
        return value;
    }

    public void setValue(Object value) {
        this.value = value;
    }
}
