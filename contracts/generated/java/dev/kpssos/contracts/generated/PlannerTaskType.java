/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The task type — exactly the `tasks_type_check` set of the planner DDL.
public enum PlannerTaskType {
    KonuCalisma("konu_calisma"),
    SoruCozumu("soru_cozumu"),
    Tekrar("tekrar"),
    Deneme("deneme"),
    DenemeAnalizi("deneme_analizi"),
    YanlisAnalizi("yanlis_analizi");

    private final String wireValue;

    PlannerTaskType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static PlannerTaskType fromWire(String value) {
        for (PlannerTaskType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown PlannerTaskType wire value: " + value);
    }
}
