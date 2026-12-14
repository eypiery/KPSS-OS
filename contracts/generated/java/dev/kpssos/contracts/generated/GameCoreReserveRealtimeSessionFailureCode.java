/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// `RESERVE_CONFLICT` (409) — same `(userId, reserveRequestId)` reused with a different `mode` or `scope`. `RESERVE_INVALID` (400) — malformed request or forbidden `userId` field. `INSUFFICIENT_QUESTIONS` (400) — selected scope has fewer than the required items.
public enum GameCoreReserveRealtimeSessionFailureCode {
    RESERVECONFLICT("RESERVE_CONFLICT"),
    RESERVEINVALID("RESERVE_INVALID"),
    INSUFFICIENTQUESTIONS("INSUFFICIENT_QUESTIONS");

    private final String wireValue;

    GameCoreReserveRealtimeSessionFailureCode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static GameCoreReserveRealtimeSessionFailureCode fromWire(String value) {
        for (GameCoreReserveRealtimeSessionFailureCode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown GameCoreReserveRealtimeSessionFailureCode wire value: " + value);
    }
}
