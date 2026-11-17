/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// `ItemExplanation.kind`.
public enum DeliveryGamePoolExplanationKind {
    Kural("kural"),
    Hata("hata");

    private final String wireValue;

    DeliveryGamePoolExplanationKind(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static DeliveryGamePoolExplanationKind fromWire(String value) {
        for (DeliveryGamePoolExplanationKind v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown DeliveryGamePoolExplanationKind wire value: " + value);
    }
}
