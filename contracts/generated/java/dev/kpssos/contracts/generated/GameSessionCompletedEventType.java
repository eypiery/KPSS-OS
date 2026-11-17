/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal (= `EVENT_TYPES.GAME_SESSION_COMPLETED`).
public enum GameSessionCompletedEventType {
    GameSessionCompleted("game.session.completed");

    private final String wireValue;

    GameSessionCompletedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static GameSessionCompletedEventType fromWire(String value) {
        for (GameSessionCompletedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown GameSessionCompletedEventType wire value: " + value);
    }
}
