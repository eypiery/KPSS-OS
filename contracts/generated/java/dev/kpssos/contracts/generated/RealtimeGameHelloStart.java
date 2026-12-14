/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Session start parameters inside `hello` (CLOSED). Mode and scope match Game Core (`gameCore.finalizeSession`).
public final class RealtimeGameHelloStart {
    // required — Requested game mode (`hizli-tur`).
    private GameCoreGameMode mode;
    // required — Requested session scope (`karisik` | `ders` | `konu`).
    private GameCoreFinalizeScope scope;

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
