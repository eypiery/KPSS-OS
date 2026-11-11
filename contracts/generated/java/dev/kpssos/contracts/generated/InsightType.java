/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The insight type (`insights.type`, CHECK) — exactly the Analytics domain `InsightType` set.
public enum InsightType {
    ZayifKonu("zayif_konu"),
    DususTrendi("dusus_trendi"),
    YukselisTrendi("yukselis_trendi"),
    TekrarBirikimi("tekrar_birikimi"),
    Davranissal("davranissal"),
    SureYonetimi("sure_yonetimi"),
    AgirlikSapmasi("agirlik_sapmasi"),
    DevirTikanmasi("devir_tikanmasi");

    private final String wireValue;

    InsightType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static InsightType fromWire(String value) {
        for (InsightType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown InsightType wire value: " + value);
    }
}
