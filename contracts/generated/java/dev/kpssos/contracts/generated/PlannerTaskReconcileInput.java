/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The input the reconcile decision really used (T4, T10 `LegacyReconcileDecision`): `progressTotal` = `counts.get(id) ?? 0`. `null` on every fact that is not a `reconciled` fact.
public final class PlannerTaskReconcileInput {
    // required — The progress total legacy compared with `target_questions` (`counts.get(id) ?? 0`), exact: any integer legacy received (IEEE-754 safe integers).
    private long progressTotal;

    public long getProgressTotal() {
        return progressTotal;
    }

    public void setProgressTotal(long progressTotal) {
        this.progressTotal = progressTotal;
    }
}
