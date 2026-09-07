/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Whether the item tracks a topic (konu) or a wrong answer (yanlis).
public enum SrRefType {
    Konu("konu"),
    Yanlis("yanlis");

    private final String wireValue;

    SrRefType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static SrRefType fromWire(String value) {
        for (SrRefType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown SrRefType wire value: " + value);
    }
}
