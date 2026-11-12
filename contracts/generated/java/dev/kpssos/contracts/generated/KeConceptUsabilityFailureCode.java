/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// `SHADOW_NOT_READY` — the KE shadow has not completed its baseline backfill, so `UNKNOWN` would be misleading; the caller must not treat any id as unknown.
public enum KeConceptUsabilityFailureCode {
    SHADOWNOTREADY("SHADOW_NOT_READY");

    private final String wireValue;

    KeConceptUsabilityFailureCode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeConceptUsabilityFailureCode fromWire(String value) {
        for (KeConceptUsabilityFailureCode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeConceptUsabilityFailureCode wire value: " + value);
    }
}
