/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One baseline page: learners in strictly ascending user id order (at most `limit`), each with its rows and stream positions, all read in ONE `REPEATABLE READ READ ONLY` transaction; `nextAfterUserId` is the cursor of the next page or `null` on the last page.
public final class GetPlannerBaselineResponse {
    // required — The page's learners, strictly ascending by user id, at most the request `limit` (<= 10). Both are cross-element / cross-message rules JSON Schema does not express here: the producer guarantees them and a consumer checks them (`hasPlannerBaselinePageOrder`).
    private java.util.List<PlannerBaselineLearner> learners;
    // required, nullable — The keyset cursor for the next page (the last learner's user id), or `null` when this is the last page.
    private String nextAfterUserId;

    public java.util.List<PlannerBaselineLearner> getLearners() {
        return learners;
    }

    public void setLearners(java.util.List<PlannerBaselineLearner> learners) {
        this.learners = learners;
    }

    public String getNextAfterUserId() {
        return nextAfterUserId;
    }

    public void setNextAfterUserId(String nextAfterUserId) {
        this.nextAfterUserId = nextAfterUserId;
    }
}
