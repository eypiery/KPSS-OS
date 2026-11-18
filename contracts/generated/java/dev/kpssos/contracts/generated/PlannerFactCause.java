/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The legacy Planner writer whose statement wrote the row (T4), shared by both Planner facts: `provisioned` = ensureProvisioned, `task_status_set` = setTaskStatus, `rest_day` = declareRestDay, `carryover` = carryOverPendingTasks, `sealed` = sealDay, `reconciled` = reconcileTasks, `appended` = appendTask, `imported` = importProgram. Producer-defined and CLOSED: a new value is a new version.
public enum PlannerFactCause {
    Provisioned("provisioned"),
    TaskStatusSet("task_status_set"),
    RestDay("rest_day"),
    Carryover("carryover"),
    Sealed_("sealed"),
    Reconciled("reconciled"),
    Appended("appended"),
    Imported("imported");

    private final String wireValue;

    PlannerFactCause(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static PlannerFactCause fromWire(String value) {
        for (PlannerFactCause v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown PlannerFactCause wire value: " + value);
    }
}
