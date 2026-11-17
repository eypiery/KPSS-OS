/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The Class-B pointer `<root>/CURRENT.json`: which sealed generation content-api serves. Swapped by write-temp + atomic rename (W6-A writer); rollback re-points to a re-verified earlier generation and sets `pinned` (T8); the materializer refuses to seal while `pinned` until `unpin`. CLOSED; every field required.
public final class DeliveryPointer {
    // required
    private DeliveryPointerVersion pointerVersion;
    // required — The served generation's `generationSequence`.
    private long generationSequence;
    // required — The served generation's `manifestKey`; a loader verifies the manifest hashes to it.
    private String manifestKey;
    // required, nullable — The `manifestKey` the pointer named before this switch (`null` for the first pointer).
    private String previousManifestKey;
    // required — Rollback hold (T8): `true` after a rollback or `pin`, cleared by `unpin`.
    private boolean pinned;
    // required — When the pointer was written, UTC (`Z`); g0's pointer uses `1970-01-01T00:00:00.000Z`.
    private String switchedAt;
    // required — Why the pointer was written (e.g. baseline, materialized, rollback, pin, unpin) — operator text, no business ids required.
    private String reason;

    public DeliveryPointerVersion getPointerVersion() {
        return pointerVersion;
    }

    public void setPointerVersion(DeliveryPointerVersion pointerVersion) {
        this.pointerVersion = pointerVersion;
    }

    public long getGenerationSequence() {
        return generationSequence;
    }

    public void setGenerationSequence(long generationSequence) {
        this.generationSequence = generationSequence;
    }

    public String getManifestKey() {
        return manifestKey;
    }

    public void setManifestKey(String manifestKey) {
        this.manifestKey = manifestKey;
    }

    public String getPreviousManifestKey() {
        return previousManifestKey;
    }

    public void setPreviousManifestKey(String previousManifestKey) {
        this.previousManifestKey = previousManifestKey;
    }

    public boolean getPinned() {
        return pinned;
    }

    public void setPinned(boolean pinned) {
        this.pinned = pinned;
    }

    public String getSwitchedAt() {
        return switchedAt;
    }

    public void setSwitchedAt(String switchedAt) {
        this.switchedAt = switchedAt;
    }

    public String getReason() {
        return reason;
    }

    public void setReason(String reason) {
        this.reason = reason;
    }
}
