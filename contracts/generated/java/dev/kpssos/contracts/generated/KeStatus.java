/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// KE content lifecycle status (Core `KE_STATUS_VALUES`, Content Spec §17.1), in order.
public enum KeStatus {
    Draft("draft"),
    Review("review"),
    Approved("approved"),
    Published("published"),
    Deprecated("deprecated"),
    Archived("archived");

    private final String wireValue;

    KeStatus(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeStatus fromWire(String value) {
        for (KeStatus v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeStatus wire value: " + value);
    }
}
