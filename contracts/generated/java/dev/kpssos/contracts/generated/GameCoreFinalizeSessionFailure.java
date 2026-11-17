/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The typed failure detail of the command. `storedVersion` is present exactly when `code` is `FINALIZATION_CONFLICT`: the stored finalization version, or `null` when the stored result predates migration 0002 (no finalization row). CLOSED.
public final class GameCoreFinalizeSessionFailure {
    // required
    private GameCoreFinalizeSessionFailureCode code;
    // required — Human-readable diagnostic; never contains the answer key or another learner's data.
    private String message;
    // optional, nullable — `FINALIZATION_CONFLICT` only: the stored finalization version, or `null` for a pre-0002 stored result.
    private Long storedVersion;

    public GameCoreFinalizeSessionFailureCode getCode() {
        return code;
    }

    public void setCode(GameCoreFinalizeSessionFailureCode code) {
        this.code = code;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }

    public Long getStoredVersion() {
        return storedVersion;
    }

    public void setStoredVersion(Long storedVersion) {
        this.storedVersion = storedVersion;
    }
}
