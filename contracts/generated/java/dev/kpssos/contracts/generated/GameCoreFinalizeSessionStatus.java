/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// `COMMITTED` — this call committed the finalization. `ALREADY_COMMITTED` — an earlier call committed the same `(finalizationVersion, evidenceDigest)` (or, user path only, a result written before migration 0002 exists); the stored result is returned and nothing is written.
public enum GameCoreFinalizeSessionStatus {
    COMMITTED("COMMITTED"),
    ALREADYCOMMITTED("ALREADY_COMMITTED");

    private final String wireValue;

    GameCoreFinalizeSessionStatus(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static GameCoreFinalizeSessionStatus fromWire(String value) {
        for (GameCoreFinalizeSessionStatus v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown GameCoreFinalizeSessionStatus wire value: " + value);
    }
}
