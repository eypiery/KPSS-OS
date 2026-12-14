/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Closed command request to reserve a realtime-owned session. Never carries `userId` (derived from verified Authorization Bearer, §RT14).
public final class GameCoreReserveRealtimeSessionRequest {
    // required — Caller-generated idempotency key (UUID) reused across retries of one accepted `hello`.
    private String reserveRequestId;
    // required — Requested game mode (`hizli-tur`).
    private GameCoreGameMode mode;
    // required — Requested session scope (`karisik` | `ders` | `konu`).
    private GameCoreFinalizeScope scope;

    public String getReserveRequestId() {
        return reserveRequestId;
    }

    public void setReserveRequestId(String reserveRequestId) {
        this.reserveRequestId = reserveRequestId;
    }

    public GameCoreGameMode getMode() {
        return mode;
    }

    public void setMode(GameCoreGameMode mode) {
        this.mode = mode;
    }

    public GameCoreFinalizeScope getScope() {
        return scope;
    }

    public void setScope(GameCoreFinalizeScope scope) {
        this.scope = scope;
    }
}
