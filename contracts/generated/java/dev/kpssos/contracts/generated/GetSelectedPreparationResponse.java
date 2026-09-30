/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The caller's selected Preparation, in the one accepted canonical Preparation representation (shared/preparation.v1.json) — its pinned `examVersionId` / `curriculumVersionId` travel with it. A caller with no resolvable selected Preparation does NOT receive a success: the query fails closed with GetSelectedPreparationFailureCode.
public final class GetSelectedPreparationResponse {
    // required
    private Preparation preparation;

    public Preparation getPreparation() {
        return preparation;
    }

    public void setPreparation(Preparation preparation) {
        this.preparation = preparation;
    }
}
