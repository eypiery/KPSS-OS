/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Version-pinning resolution mode (Core `RESOLUTION_MODE_VALUES`, Content Spec §9.4).
public enum KeResolutionMode {
    Pinned("pinned"),
    Tracking("tracking");

    private final String wireValue;

    KeResolutionMode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeResolutionMode fromWire(String value) {
        for (KeResolutionMode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeResolutionMode wire value: " + value);
    }
}
