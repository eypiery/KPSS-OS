/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Bounded, CLOSED payload: stable identifiers plus the server-computed result summary of the committed finalization (§C9.1). No answers, no answer key, no scope slugs.
public final class GameSessionCompletedPayload {
    // required — The finalized game session.
    private String sessionId;
    // required — The session owner (Supabase Auth `sub`); a plain value, not a foreign key.
    private String userId;
    // required
    private GameSessionCompletedMode mode;
    // required — The committed finalization version.
    private long finalizationVersion;
    // required — The server-computed total score.
    private long totalScore;
    // required
    private long correctCount;
    // required
    private long wrongCount;
    // required
    private boolean isPerfect;
    // required — Sum of the answers' `elapsedMs`.
    private long durationMs;
    // required — The session's `completed_at` after the finalization commit.
    private String completedAt;

    public String getSessionId() {
        return sessionId;
    }

    public void setSessionId(String sessionId) {
        this.sessionId = sessionId;
    }

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public GameSessionCompletedMode getMode() {
        return mode;
    }

    public void setMode(GameSessionCompletedMode mode) {
        this.mode = mode;
    }

    public long getFinalizationVersion() {
        return finalizationVersion;
    }

    public void setFinalizationVersion(long finalizationVersion) {
        this.finalizationVersion = finalizationVersion;
    }

    public long getTotalScore() {
        return totalScore;
    }

    public void setTotalScore(long totalScore) {
        this.totalScore = totalScore;
    }

    public long getCorrectCount() {
        return correctCount;
    }

    public void setCorrectCount(long correctCount) {
        this.correctCount = correctCount;
    }

    public long getWrongCount() {
        return wrongCount;
    }

    public void setWrongCount(long wrongCount) {
        this.wrongCount = wrongCount;
    }

    public boolean getIsPerfect() {
        return isPerfect;
    }

    public void setIsPerfect(boolean isPerfect) {
        this.isPerfect = isPerfect;
    }

    public long getDurationMs() {
        return durationMs;
    }

    public void setDurationMs(long durationMs) {
        this.durationMs = durationMs;
    }

    public String getCompletedAt() {
        return completedAt;
    }

    public void setCompletedAt(String completedAt) {
        this.completedAt = completedAt;
    }
}
