/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The server-computed game result (the `game_results` row; field-for-field the hand-written `GameResultDto`). Never computed from client-supplied scores. CLOSED.
public final class GameCoreFinalizeResult {
    // required — RFC 4122 UUID string. Plain identifier only — never a cross-context foreign key.
    private String sessionId;
    // required — The session owner (Supabase Auth `sub`); a plain value, not a foreign key.
    private String userId;
    // required
    private GameCoreGameMode mode;
    // required
    private GameCoreFinalizeScope scope;
    // required — `correct_count SMALLINT`.
    private long correctCount;
    // required — `wrong_count SMALLINT`.
    private long wrongCount;
    // required — Rounded percentage of correct answers among the answered items.
    private long accuracy;
    // required — `best_combo SMALLINT`.
    private long bestCombo;
    // required
    private long basePoints;
    // required
    private long comboPoints;
    // required
    private long perfectBonus;
    // required — `basePoints + comboPoints + perfectBonus`.
    private long totalScore;
    // required
    private boolean isPerfect;
    // required — Sum of the answers' `elapsedMs`.
    private long durationMs;
    // required — When the result row was written.
    private String createdAt;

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

    public GameCoreGameMode getMode() {
        return mode;
    }

    public void setMode(GameCoreGameMode mode) {
        this.mode = mode;
    }

    public GameCoreFinalizeScope getScope() {
        return scope;
    }

    public void setScope(GameCoreFinalizeScope scope) {
        this.scope = scope;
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

    public long getAccuracy() {
        return accuracy;
    }

    public void setAccuracy(long accuracy) {
        this.accuracy = accuracy;
    }

    public long getBestCombo() {
        return bestCombo;
    }

    public void setBestCombo(long bestCombo) {
        this.bestCombo = bestCombo;
    }

    public long getBasePoints() {
        return basePoints;
    }

    public void setBasePoints(long basePoints) {
        this.basePoints = basePoints;
    }

    public long getComboPoints() {
        return comboPoints;
    }

    public void setComboPoints(long comboPoints) {
        this.comboPoints = comboPoints;
    }

    public long getPerfectBonus() {
        return perfectBonus;
    }

    public void setPerfectBonus(long perfectBonus) {
        this.perfectBonus = perfectBonus;
    }

    public long getTotalScore() {
        return totalScore;
    }

    public void setTotalScore(long totalScore) {
        this.totalScore = totalScore;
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

    public String getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(String createdAt) {
        this.createdAt = createdAt;
    }
}
