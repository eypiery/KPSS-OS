/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One page of learner-state evidence from ONE owner.
public final class GetLegacyLearnerStateEvidenceResponse {
    // required
    private LegacyLearnerStateOwner owner;
    // required — The learners of this page, strictly ascending by `userId` (PostgreSQL uuid order), each at most once. Empty when the owner holds no learner after the cursor.
    private java.util.List<LegacyLearnerStateEvidence> learners;
    // required, nullable — The cursor of the next page: the last `userId` of this page when the page is FULL (`learners.length == limit`), `null` when the owner is exhausted. A consumer may also treat an empty page as exhausted.
    private String nextAfterUserId;

    public LegacyLearnerStateOwner getOwner() {
        return owner;
    }

    public void setOwner(LegacyLearnerStateOwner owner) {
        this.owner = owner;
    }

    public java.util.List<LegacyLearnerStateEvidence> getLearners() {
        return learners;
    }

    public void setLearners(java.util.List<LegacyLearnerStateEvidence> learners) {
        this.learners = learners;
    }

    public String getNextAfterUserId() {
        return nextAfterUserId;
    }

    public void setNextAfterUserId(String nextAfterUserId) {
        this.nextAfterUserId = nextAfterUserId;
    }
}
