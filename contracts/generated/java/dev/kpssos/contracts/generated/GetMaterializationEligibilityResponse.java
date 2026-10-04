/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The one positive fact: this learner MAY be materialized. It is returned ONLY when the owner's policy classifies the learner's authoritative standing as materializable; every other situation is a typed failure, never `eligible: false`. It deliberately carries no standing, no statusVersion, no timestamps and no metadata.
public final class GetMaterializationEligibilityResponse {
    // required — The learner this answer belongs to (echo of the request) — lets a consumer assert it never mixed two answers up.
    private String userId;
    // required — Always `true` in a successful response: a learner that may not be materialized (or whose eligibility is not established) is reported by a typed failure, so a consumer MUST treat any other value, or its absence, as an invalid response and MUST NOT materialize.
    private boolean eligible;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public boolean getEligible() {
        return eligible;
    }

    public void setEligible(boolean eligible) {
        this.eligible = eligible;
    }
}
