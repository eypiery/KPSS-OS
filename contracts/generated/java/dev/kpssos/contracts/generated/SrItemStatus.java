/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// aktif = active, kalici = graduated/permanent, donduruldu = frozen.
public enum SrItemStatus {
    Aktif("aktif"),
    Kalici("kalici"),
    Donduruldu("donduruldu");

    private final String wireValue;

    SrItemStatus(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static SrItemStatus fromWire(String value) {
        for (SrItemStatus v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown SrItemStatus wire value: " + value);
    }
}
