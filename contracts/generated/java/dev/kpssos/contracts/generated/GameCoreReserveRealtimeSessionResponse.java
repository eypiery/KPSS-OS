/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Session-start projection returned by Game Core on reserve (201 created or 200 idempotent replay). CLOSED.
public final class GameCoreReserveRealtimeSessionResponse {
    // required — Reserved `game_sessions.id` (`authority = 'realtime'`).
    private String sessionId;
    // required — Session expiry timestamp (UTC ISO-8601).
    private String expiresAt;
    // required
    private GameCoreGameMode mode;
    // required
    private GameCoreFinalizeScope scope;
    // required
    private String scopeLabel;
    // required
    private java.util.List<GameCoreReserveRealtimeSessionItem> items;

    public String getSessionId() {
        return sessionId;
    }

    public void setSessionId(String sessionId) {
        this.sessionId = sessionId;
    }

    public String getExpiresAt() {
        return expiresAt;
    }

    public void setExpiresAt(String expiresAt) {
        this.expiresAt = expiresAt;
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

    public java.util.List<GameCoreReserveRealtimeSessionItem> getItems() {
        return items;
    }

    public void setItems(java.util.List<GameCoreReserveRealtimeSessionItem> items) {
        this.items = items;
    }
}
