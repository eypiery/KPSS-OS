/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The pointer (`CURRENT.json`) format discriminant.
public enum DeliveryPointerVersion {
    ContentDeliveryPointerV1("content-delivery.pointer.v1");

    private final String wireValue;

    DeliveryPointerVersion(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static DeliveryPointerVersion fromWire(String value) {
        for (DeliveryPointerVersion v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown DeliveryPointerVersion wire value: " + value);
    }
}
