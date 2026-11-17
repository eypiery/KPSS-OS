/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The game mode (the hand-written `GameMode` of @kpss/contracts game.ts).
public enum GameCoreGameMode {
    HizliTur("hizli-tur");

    private final String wireValue;

    GameCoreGameMode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static GameCoreGameMode fromWire(String value) {
        for (GameCoreGameMode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown GameCoreGameMode wire value: " + value);
    }
}
