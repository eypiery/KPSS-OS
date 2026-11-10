/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The task status — exactly the `tasks_status_check` set of the planner DDL.
public enum PlannerTaskStatus {
    Bekliyor("bekliyor"),
    Tamamlandi("tamamlandi"),
    Devredildi("devredildi"),
    Iptal("iptal");

    private final String wireValue;

    PlannerTaskStatus(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static PlannerTaskStatus fromWire(String value) {
        for (PlannerTaskStatus v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown PlannerTaskStatus wire value: " + value);
    }
}
