/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Concept lifecycle operation recorded in `concept_lifecycle_event.op` (Core `CONCEPT_LIFECYCLE_OP_VALUES`, Content Spec §7.5).
public enum KeConceptLifecycleOp {
    Rename("rename"),
    Alias("alias"),
    Merge("merge"),
    Split("split"),
    Deprecate("deprecate"),
    Redirect("redirect");

    private final String wireValue;

    KeConceptLifecycleOp(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeConceptLifecycleOp fromWire(String value) {
        for (KeConceptLifecycleOp v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeConceptLifecycleOp wire value: " + value);
    }
}
