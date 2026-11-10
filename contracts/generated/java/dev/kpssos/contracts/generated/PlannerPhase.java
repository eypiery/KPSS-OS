/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The program phase of a day — exactly the `program_days_phase_check` set of the planner DDL.
public enum PlannerPhase {
    Temel("temel"),
    Gelisim("gelisim"),
    Deneme("deneme"),
    Taper("taper"),
    Sinav("sinav");

    private final String wireValue;

    PlannerPhase(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static PlannerPhase fromWire(String value) {
        for (PlannerPhase v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown PlannerPhase wire value: " + value);
    }
}
