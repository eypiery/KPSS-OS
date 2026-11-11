/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The page position and size. Nothing names a learner: the query enumerates; it never answers for one specific user.
public final class GetLegacyLearnerStateEvidenceRequest {
    // optional — Return learners strictly after this `userId` (PostgreSQL uuid order). Omit for the first page; otherwise pass the previous page's `nextAfterUserId`. Strict UUID.
    private String afterUserId;
    // optional — Maximum learners in this page. 1–500; when omitted the maximum (500) applies.
    private Long limit;

    public String getAfterUserId() {
        return afterUserId;
    }

    public void setAfterUserId(String afterUserId) {
        this.afterUserId = afterUserId;
    }

    public Long getLimit() {
        return limit;
    }

    public void setLimit(Long limit) {
        this.limit = limit;
    }
}
