/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Where the finalization comes from. `user-finish` — the bearer-scoped user `/finish` route (evidence built by the server from the stored answers; today's scoring). `realtime-game` — a service caller of the internal route (the server re-scores the evidence in order from its stored items).
public enum GameCoreFinalizeSessionSource {
    UserFinish("user-finish"),
    RealtimeGame("realtime-game");

    private final String wireValue;

    GameCoreFinalizeSessionSource(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static GameCoreFinalizeSessionSource fromWire(String value) {
        for (GameCoreFinalizeSessionSource v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown GameCoreFinalizeSessionSource wire value: " + value);
    }
}
