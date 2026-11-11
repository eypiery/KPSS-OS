/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The learner's home read model for ONE Preparation (§R5.2 — never an aggregate across Preparations) with its freshness metadata (§R7): the projection version, the composition instant, the TRT calendar date the tiles were computed for, and per source the applied watermark and stream state.
public final class GetLearnerHomeResponse {
    // required — The learner (echo of the request).
    private String userId;
    // required — The Preparation the tiles are scoped to (the learner's selected — today migrated-baseline — Preparation, resolved by read-api, §R5.2), or `null` while it is not yet resolved; then EVERY tile is `warming` (a predicate-level rule JSON Schema does not express).
    private Object preparationId;
    // required — The LearnerHome projection version the tiles were read from (the `projection_version` of the L4 rows and checkpoints; a rebuild writes version + 1 beside it, §R10).
    private long projectionVersion;
    // required — The instant read-api composed this response, as an RFC 3339 UTC timestamp (`Z`, up to microsecond precision).
    private String asOf;
    // required — The Europe/Istanbul calendar date the tiles were computed for (`today` of the dashboard formulas: today's tasks, the week window `today-7 .. today-1`, due items `nextReviewDate <= today`, program start).
    private String today;
    // required — EXACTLY one freshness entry per LearnerHome source (every `LearnerHomeSourceName` once, in that enum's order) — §R7 per-source watermark / sequence.
    private java.util.List<LearnerHomeSourceFreshness> sources;
    // required — The dashboard tiles.
    private LearnerHomeTiles tiles;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public Object getPreparationId() {
        return preparationId;
    }

    public void setPreparationId(Object preparationId) {
        this.preparationId = preparationId;
    }

    public long getProjectionVersion() {
        return projectionVersion;
    }

    public void setProjectionVersion(long projectionVersion) {
        this.projectionVersion = projectionVersion;
    }

    public String getAsOf() {
        return asOf;
    }

    public void setAsOf(String asOf) {
        this.asOf = asOf;
    }

    public String getToday() {
        return today;
    }

    public void setToday(String today) {
        this.today = today;
    }

    public java.util.List<LearnerHomeSourceFreshness> getSources() {
        return sources;
    }

    public void setSources(java.util.List<LearnerHomeSourceFreshness> sources) {
        this.sources = sources;
    }

    public LearnerHomeTiles getTiles() {
        return tiles;
    }

    public void setTiles(LearnerHomeTiles tiles) {
        this.tiles = tiles;
    }
}
