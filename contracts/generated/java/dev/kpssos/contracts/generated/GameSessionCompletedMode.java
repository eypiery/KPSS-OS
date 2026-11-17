/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The game mode of the session (the hand-written `GameMode`).
public enum GameSessionCompletedMode {
    HizliTur("hizli-tur");

    private final String wireValue;

    GameSessionCompletedMode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static GameSessionCompletedMode fromWire(String value) {
        for (GameSessionCompletedMode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown GameSessionCompletedMode wire value: " + value);
    }
}
