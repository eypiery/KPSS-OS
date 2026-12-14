/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// SERVER-ONLY (§RT22 Class C) active-session recovery checkpoint. Never sent to the client and never a durable Game Core result (§RT6). Exempt from the client learner key ban because it carries `userId`, `evidence`, and `items[].correctIndex`.
public final class RealtimeGameCheckpoint {
    // required — RFC 4122 UUID string. Plain identifier only — never a cross-context foreign key.
    private String sessionId;
    // required — RFC 4122 UUID string. Plain identifier only — never a cross-context foreign key.
    private String userId;
    // required
    private GameCoreGameMode mode;
    // required
    private GameCoreFinalizeScope scope;
    // required
    private String scopeLabel;
    // required — Lower-case hex SHA-256 of the opaque resume token.
    private String resumeTokenHash;
    // required — ISO-8601 / RFC 3339 timestamp in UTC, e.g. 2026-09-07T12:00:00.000Z.
    private String expiresAt;
    // required — ISO-8601 / RFC 3339 timestamp in UTC, e.g. 2026-09-07T12:00:00.000Z.
    private String checkpointedAt;
    // required
    private long currentIndex;
    // required
    private long combo;
    // required
    private long score;
    // required
    private java.util.List<RealtimeGameServerItem> items;
    // required
    private GameCoreFinalizeEvidence evidence;
    // required
    private RealtimeGameCheckpointStatus status;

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

    public String getScopeLabel() {
        return scopeLabel;
    }

    public void setScopeLabel(String scopeLabel) {
        this.scopeLabel = scopeLabel;
    }

    public String getResumeTokenHash() {
        return resumeTokenHash;
    }

    public void setResumeTokenHash(String resumeTokenHash) {
        this.resumeTokenHash = resumeTokenHash;
    }

    public String getExpiresAt() {
        return expiresAt;
    }

    public void setExpiresAt(String expiresAt) {
        this.expiresAt = expiresAt;
    }

    public String getCheckpointedAt() {
        return checkpointedAt;
    }

    public void setCheckpointedAt(String checkpointedAt) {
        this.checkpointedAt = checkpointedAt;
    }

    public long getCurrentIndex() {
        return currentIndex;
    }

    public void setCurrentIndex(long currentIndex) {
        this.currentIndex = currentIndex;
    }

    public long getCombo() {
        return combo;
    }

    public void setCombo(long combo) {
        this.combo = combo;
    }

    public long getScore() {
        return score;
    }

    public void setScore(long score) {
        this.score = score;
    }

    public java.util.List<RealtimeGameServerItem> getItems() {
        return items;
    }

    public void setItems(java.util.List<RealtimeGameServerItem> items) {
        this.items = items;
    }

    public GameCoreFinalizeEvidence getEvidence() {
        return evidence;
    }

    public void setEvidence(GameCoreFinalizeEvidence evidence) {
        this.evidence = evidence;
    }

    public RealtimeGameCheckpointStatus getStatus() {
        return status;
    }

    public void setStatus(RealtimeGameCheckpointStatus status) {
        this.status = status;
    }
}
