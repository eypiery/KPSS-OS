/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// unuttum = forgot, kismen = partial, hatirladim = recalled.
public enum SrReviewResult {
    Unuttum("unuttum"),
    Kismen("kismen"),
    Hatirladim("hatirladim");

    private final String wireValue;

    SrReviewResult(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static SrReviewResult fromWire(String value) {
        for (SrReviewResult v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown SrReviewResult wire value: " + value);
    }
}
