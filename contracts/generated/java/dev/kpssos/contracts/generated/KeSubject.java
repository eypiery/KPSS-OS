/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The five fixed KE subjects (Core `KE_SUBJECT_VALUES`, Content Spec §7.3 / §10.2), in order.
public enum KeSubject {
    Matematik("matematik"),
    Tarih("tarih"),
    Cografya("cografya"),
    Vatandaslik("vatandaslik"),
    Turkce("turkce");

    private final String wireValue;

    KeSubject(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeSubject fromWire(String value) {
        for (KeSubject v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeSubject wire value: " + value);
    }
}
