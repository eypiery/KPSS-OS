/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `insight.changed` payload after the insight was REMOVED (a backup import replaced the learner's insights and did not write it back): only the identity and `deleted: true`. CLOSED (`additionalProperties: false`): a tombstone carries no live field at all.
public final class InsightTombstone {
    // required — Owning learner of the removed insight.
    private String userId;
    // required — The removed `insights` row id.
    private String insightId;
    // required — Always `true` for a tombstone.
    private boolean deleted;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getInsightId() {
        return insightId;
    }

    public void setInsightId(String insightId) {
        this.insightId = insightId;
    }

    public boolean getDeleted() {
        return deleted;
    }

    public void setDeleted(boolean deleted) {
        this.deleted = deleted;
    }
}
