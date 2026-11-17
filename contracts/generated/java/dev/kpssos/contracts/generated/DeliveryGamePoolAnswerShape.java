/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// `AnswerShape` of a pool item.
public enum DeliveryGamePoolAnswerShape {
    Metin("metin"),
    Sayi("sayi"),
    Yil("yil"),
    Tarih("tarih");

    private final String wireValue;

    DeliveryGamePoolAnswerShape(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static DeliveryGamePoolAnswerShape fromWire(String value) {
        for (DeliveryGamePoolAnswerShape v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown DeliveryGamePoolAnswerShape wire value: " + value);
    }
}
