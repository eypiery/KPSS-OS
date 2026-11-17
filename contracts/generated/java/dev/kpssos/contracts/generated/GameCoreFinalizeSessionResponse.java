/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The command result: the stored finalization and its server-computed result. CLOSED.
public final class GameCoreFinalizeSessionResponse {
    // required — Echo of the finalized session.
    private String sessionId;
    // required — The STORED finalization version.
    private long finalizationVersion;
    // required
    private GameCoreFinalizeSessionStatus status;
    // required
    private String evidenceDigest;
    // required
    private GameCoreFinalizeResult result;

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

    public GameCoreFinalizeSessionStatus getStatus() {
        return status;
    }

    public void setStatus(GameCoreFinalizeSessionStatus status) {
        this.status = status;
    }

    public String getEvidenceDigest() {
        return evidenceDigest;
    }

    public void setEvidenceDigest(String evidenceDigest) {
        this.evidenceDigest = evidenceDigest;
    }

    public GameCoreFinalizeResult getResult() {
        return result;
    }

    public void setResult(GameCoreFinalizeResult result) {
        this.result = result;
    }
}
