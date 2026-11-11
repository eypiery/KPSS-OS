/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The freshness of one source for this learner (§R7).
public final class LearnerHomeSourceFreshness {
    // required — The source.
    private LearnerHomeSourceName source;
    // required — The learner's last applied stream sequence of this source (`projection_checkpoints.last_applied_sequence`); 0 when nothing has been applied. The causal read-your-writes check (W4-R, §R6) compares it with a session's write high-water.
    private long watermark;
    // required — The learner's stream state of this source.
    private LearnerHomeStreamState streamState;

    public LearnerHomeSourceName getSource() {
        return source;
    }

    public void setSource(LearnerHomeSourceName source) {
        this.source = source;
    }

    public long getWatermark() {
        return watermark;
    }

    public void setWatermark(long watermark) {
        this.watermark = watermark;
    }

    public LearnerHomeStreamState getStreamState() {
        return streamState;
    }

    public void setStreamState(LearnerHomeStreamState streamState) {
        this.streamState = streamState;
    }
}
