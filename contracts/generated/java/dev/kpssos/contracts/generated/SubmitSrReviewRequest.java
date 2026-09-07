/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

public final class SubmitSrReviewRequest {
    // required — The SR item being reviewed.
    private String srItemId;
    // required
    private SrReviewResult result;

    public String getSrItemId() {
        return srItemId;
    }

    public void setSrItemId(String srItemId) {
        this.srItemId = srItemId;
    }

    public SrReviewResult getResult() {
        return result;
    }

    public void setResult(SrReviewResult result) {
        this.result = result;
    }
}
