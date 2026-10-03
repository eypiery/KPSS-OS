/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The learner whose migrated baseline Preparation is requested. `userId` is accepted ONLY from an authenticated, allowlisted internal workload (never from a browser, an end-user token or a forwarded identity header). No other field selects or filters the answer: a consumer cannot ask for 'the selected', 'the newest' or a specific Preparation through this query.
public final class GetMigratedBaselinePreparationRequest {
    // required — The learner (the canonical Supabase Auth `sub`) the migrated baseline belongs to. Strict UUID.
    private String userId;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }
}
