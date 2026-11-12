/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// `USABLE` — the concept exists, its lifecycle status is `published` and it has no redirect. `NOT_USABLE` — the concept exists but is not `published` or is redirected (see `redirectToConceptId`). `UNKNOWN` — no such concept in the KE shadow.
public enum KeConceptUsabilityVerdict {
    USABLE("USABLE"),
    NOTUSABLE("NOT_USABLE"),
    UNKNOWN("UNKNOWN");

    private final String wireValue;

    KeConceptUsabilityVerdict(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeConceptUsabilityVerdict fromWire(String value) {
        for (KeConceptUsabilityVerdict v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeConceptUsabilityVerdict wire value: " + value);
    }
}
