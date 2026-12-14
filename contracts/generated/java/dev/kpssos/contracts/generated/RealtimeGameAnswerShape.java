/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Expected answer shape of a game item (matches hand-written `AnswerShape`).
public enum RealtimeGameAnswerShape {
    Yil("yil"),
    Tarih("tarih"),
    Sayi("sayi"),
    Metin("metin");

    private final String wireValue;

    RealtimeGameAnswerShape(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static RealtimeGameAnswerShape fromWire(String value) {
        for (RealtimeGameAnswerShape v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown RealtimeGameAnswerShape wire value: " + value);
    }
}
