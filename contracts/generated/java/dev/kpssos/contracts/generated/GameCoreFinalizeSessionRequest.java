/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The finalization command. On the wire the `{sessionId}` path segment must equal `sessionId`. CLOSED.
public final class GameCoreFinalizeSessionRequest {
    // required — The game session to finalize (`game_sessions.id`).
    private String sessionId;
    // required — The finalization version (an integer >= 1; the user path always sends 1). Stored as `game_session_finalizations.finalization_version INT CHECK > 0`.
    private long finalizationVersion;
    // required
    private GameCoreFinalizeSessionSource source;
    // required
    private GameCoreFinalizeEvidence evidence;
    // required — When the caller issued the command (ISO-8601 UTC). Informational: never part of the evidence digest, never used for scoring.
    private String requestedAt;

    public String getSessionId() {
        return sessionId;
    }

    public void setSessionId(String sessionId) {
        this.sessionId = sessionId;
    }

    public long getFinalizationVersion() {
        return finalizationVersion;
    }

    public void setFinalizationVersion(long finalizationVersion) {
        this.finalizationVersion = finalizationVersion;
    }

    public GameCoreFinalizeSessionSource getSource() {
        return source;
    }

    public void setSource(GameCoreFinalizeSessionSource source) {
        this.source = source;
    }

    public GameCoreFinalizeEvidence getEvidence() {
        return evidence;
    }

    public void setEvidence(GameCoreFinalizeEvidence evidence) {
        this.evidence = evidence;
    }

    public String getRequestedAt() {
        return requestedAt;
    }

    public void setRequestedAt(String requestedAt) {
        this.requestedAt = requestedAt;
    }
}
