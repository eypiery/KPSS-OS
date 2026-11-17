/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The aggregate kind: one game session.
public enum GameSessionCompletedAggregateType {
    GameSession("game-session");

    private final String wireValue;

    GameSessionCompletedAggregateType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static GameSessionCompletedAggregateType fromWire(String value) {
        for (GameSessionCompletedAggregateType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown GameSessionCompletedAggregateType wire value: " + value);
    }
}
