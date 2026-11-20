/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The learner whose AI learner context is requested. `userId` is accepted only from the authenticated internal caller `ai-api`. The Preparation is NOT a request field: read-api resolves the learner's selected Preparation itself (§R5.2) — a caller can never point the read at another Preparation. CLOSED: no other selector.
public final class GetAiLearnerContextRequest {
    // required — The learner. Strict UUID.
    private String userId;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }
}
