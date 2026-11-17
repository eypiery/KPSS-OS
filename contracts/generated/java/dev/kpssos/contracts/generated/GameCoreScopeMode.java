/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The session scope kind (the discriminant of the hand-written `GameScope`).
public enum GameCoreScopeMode {
    Karisik("karisik"),
    Ders("ders"),
    Konu("konu");

    private final String wireValue;

    GameCoreScopeMode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static GameCoreScopeMode fromWire(String value) {
        for (GameCoreScopeMode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown GameCoreScopeMode wire value: " + value);
    }
}
