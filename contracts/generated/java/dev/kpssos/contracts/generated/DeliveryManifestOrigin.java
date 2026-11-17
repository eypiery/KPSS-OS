/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// `STUDY_CONTENT_BASELINE` — g0, built from @kpss/study-content (fixed `createdAt` 1970-01-01T00:00:00.000Z so it is reproducible); `MATERIALIZED` — sealed by the materializer from the publication stream (wall-clock `createdAt`).
public enum DeliveryManifestOrigin {
    STUDYCONTENTBASELINE("STUDY_CONTENT_BASELINE"),
    MATERIALIZED("MATERIALIZED");

    private final String wireValue;

    DeliveryManifestOrigin(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static DeliveryManifestOrigin fromWire(String value) {
        for (DeliveryManifestOrigin v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown DeliveryManifestOrigin wire value: " + value);
    }
}
