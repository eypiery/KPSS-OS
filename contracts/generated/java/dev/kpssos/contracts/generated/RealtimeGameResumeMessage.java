/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Client -> server reconnect handshake to rebind an existing realtime session (D-W12-7, §RT22). Verified `sub` must match the checkpoint's owner.
public final class RealtimeGameResumeMessage {
    // required — Message type discriminant (`resume`).
    private String type;
    // required — Caller bearer JWT verified locally by the Go server via JWKS (§RT14).
    private String token;
    // required — Existing Game Core session id to rebind.
    private String sessionId;
    // required — Opaque resume token issued in `welcome`.
    private String resumeToken;

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public String getToken() {
        return token;
    }

    public void setToken(String token) {
        this.token = token;
    }

    public String getSessionId() {
        return sessionId;
    }

    public void setSessionId(String sessionId) {
        this.sessionId = sessionId;
    }

    public String getResumeToken() {
        return resumeToken;
    }

    public void setResumeToken(String resumeToken) {
        this.resumeToken = resumeToken;
    }
}
