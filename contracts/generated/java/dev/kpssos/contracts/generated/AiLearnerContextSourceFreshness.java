/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The freshness of one source for this learner (§R7), read in the same snapshot as the data.
public final class AiLearnerContextSourceFreshness {
    // required — The source.
    private AiLearnerContextSourceName source;
    // required — The learner's last applied stream sequence of this source; 0 when nothing has been applied.
    private long watermark;
    // required — The source freshness.
    private AiLearnerContextFreshness freshness;

    public AiLearnerContextSourceName getSource() {
        return source;
    }

    public void setSource(AiLearnerContextSourceName source) {
        this.source = source;
    }

    public long getWatermark() {
        return watermark;
    }

    public void setWatermark(long watermark) {
        this.watermark = watermark;
    }

    public AiLearnerContextFreshness getFreshness() {
        return freshness;
    }

    public void setFreshness(AiLearnerContextFreshness freshness) {
        this.freshness = freshness;
    }
}
