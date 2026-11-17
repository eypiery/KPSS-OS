/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The manifest format discriminant.
public enum DeliveryManifestVersion {
    ContentDeliveryManifestV1("content-delivery.manifest.v1");

    private final String wireValue;

    DeliveryManifestVersion(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static DeliveryManifestVersion fromWire(String value) {
        for (DeliveryManifestVersion v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown DeliveryManifestVersion wire value: " + value);
    }
}
