/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The typed failures. `FINALIZATION_CONFLICT` (409) — a different evidence digest under the stored version, any other version after a commit, or (service path) a pre-0002 stored result; carries `storedVersion`. `SESSION_NOT_FOUND` (404) — no such session for the caller. `SESSION_NOT_FINALIZABLE` (409) — the session is `abandoned` or `expired`. `EVIDENCE_INVALID` (400) — the evidence names an item outside the session, repeats an `itemId`, or violates this schema; nothing is written.
public enum GameCoreFinalizeSessionFailureCode {
    FINALIZATIONCONFLICT("FINALIZATION_CONFLICT"),
    SESSIONNOTFOUND("SESSION_NOT_FOUND"),
    SESSIONNOTFINALIZABLE("SESSION_NOT_FINALIZABLE"),
    EVIDENCEINVALID("EVIDENCE_INVALID");

    private final String wireValue;

    GameCoreFinalizeSessionFailureCode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static GameCoreFinalizeSessionFailureCode fromWire(String value) {
        for (GameCoreFinalizeSessionFailureCode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown GameCoreFinalizeSessionFailureCode wire value: " + value);
    }
}
