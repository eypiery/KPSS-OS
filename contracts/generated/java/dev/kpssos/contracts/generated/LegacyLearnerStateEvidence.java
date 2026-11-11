/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One learner and the labels of the owner's datasets that hold at least one of that learner's rows. Nothing else — no row, no count, no timestamp.
public final class LegacyLearnerStateEvidence {
    // required — The learner (the canonical Supabase Auth `sub`), exactly as the owner stores `user_id`.
    private String userId;
    // required — Non-empty (a learner without evidence is never listed), duplicate-free, in the canonical `LegacyLearnerStateDataset` enum order, and only labels that belong to the responding `owner`.
    private java.util.List<LegacyLearnerStateDataset> datasets;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public java.util.List<LegacyLearnerStateDataset> getDatasets() {
        return datasets;
    }

    public void setDatasets(java.util.List<LegacyLearnerStateDataset> datasets) {
        this.datasets = datasets;
    }
}
