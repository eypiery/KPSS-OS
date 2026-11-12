/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Governance RFC stage (Core `RFC_STAGE_VALUES`, Governance §11), in order.
public enum KeRfcStage {
    Draft("draft"),
    Review("review"),
    ConsistencyCheck("consistency_check"),
    Decision("decision"),
    Adr("adr"),
    ApplyFanOut("apply_fan_out"),
    Release("release");

    private final String wireValue;

    KeRfcStage(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeRfcStage fromWire(String value) {
        for (KeRfcStage v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeRfcStage wire value: " + value);
    }
}
