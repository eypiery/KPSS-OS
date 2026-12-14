/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Typed failure detail for `gameCore.reserveRealtimeSession` v1. CLOSED.
public final class GameCoreReserveRealtimeSessionFailure {
    // required
    private GameCoreReserveRealtimeSessionFailureCode code;
    // required
    private String message;

    public GameCoreReserveRealtimeSessionFailureCode getCode() {
        return code;
    }

    public void setCode(GameCoreReserveRealtimeSessionFailureCode code) {
        this.code = code;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }
}
