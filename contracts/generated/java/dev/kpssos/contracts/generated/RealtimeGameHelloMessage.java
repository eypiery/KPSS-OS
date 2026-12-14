/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Client -> server initial handshake to start a new realtime session (D-W12-7). Bearer travels ONLY in `token`, never in the WebSocket URL.
public final class RealtimeGameHelloMessage {
    // required — Message type discriminant (`hello`).
    private String type;
    // required — Caller bearer JWT verified locally by the Go server via JWKS (§RT14).
    private String token;
    // required — New session mode and scope.
    private RealtimeGameHelloStart start;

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

    public RealtimeGameHelloStart getStart() {
        return start;
    }

    public void setStart(RealtimeGameHelloStart start) {
        this.start = start;
    }
}
