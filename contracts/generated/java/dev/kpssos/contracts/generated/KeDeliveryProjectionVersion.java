/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The delivery projection version of every Wave 6 KE delivery body (T9). A different projection is a new version string, never a silent change.
public enum KeDeliveryProjectionVersion {
    KeDeliveryV1("ke-delivery-v1");

    private final String wireValue;

    KeDeliveryProjectionVersion(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeDeliveryProjectionVersion fromWire(String value) {
        for (KeDeliveryProjectionVersion v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeDeliveryProjectionVersion wire value: " + value);
    }
}
