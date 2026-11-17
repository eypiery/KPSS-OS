/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The sealed manifest of ONE generation (`manifest.json`). Immutable once sealed; `manifestKey = sha256(JCS(this object))`. `entries` is sorted ascending by (`artifactKind`, `logicalKey`) as UTF-16 code units and holds at most one entry per (`artifactKind`, `logicalKey`); every `artifactKey` it names (READY, or HELD with a key) is present in the generation directory under the folder its `visibility` selects.
public final class DeliveryManifest {
    // required
    private DeliveryManifestVersion manifestVersion;
    // required — The generation number (g0 = 0); the directory name is this number zero-padded to 6 digits.
    private long generationSequence;
    // required, nullable — The `manifestKey` of the generation this one was built on (`null` for g0).
    private String parentManifestKey;
    // required — Seal time, UTC (`Z`). g0 uses the fixed literal `1970-01-01T00:00:00.000Z`.
    private String createdAt;
    // required
    private DeliveryManifestOrigin origin;
    // required
    private DeliveryManifestSources sources;
    // required — Every artifact of the generation, sorted by (`artifactKind`, `logicalKey`).
    private java.util.List<DeliveryManifestEntry> entries;

    public DeliveryManifestVersion getManifestVersion() {
        return manifestVersion;
    }

    public void setManifestVersion(DeliveryManifestVersion manifestVersion) {
        this.manifestVersion = manifestVersion;
    }

    public long getGenerationSequence() {
        return generationSequence;
    }

    public void setGenerationSequence(long generationSequence) {
        this.generationSequence = generationSequence;
    }

    public String getParentManifestKey() {
        return parentManifestKey;
    }

    public void setParentManifestKey(String parentManifestKey) {
        this.parentManifestKey = parentManifestKey;
    }

    public String getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(String createdAt) {
        this.createdAt = createdAt;
    }

    public DeliveryManifestOrigin getOrigin() {
        return origin;
    }

    public void setOrigin(DeliveryManifestOrigin origin) {
        this.origin = origin;
    }

    public DeliveryManifestSources getSources() {
        return sources;
    }

    public void setSources(DeliveryManifestSources sources) {
        this.sources = sources;
    }

    public java.util.List<DeliveryManifestEntry> getEntries() {
        return entries;
    }

    public void setEntries(java.util.List<DeliveryManifestEntry> entries) {
        this.entries = entries;
    }
}
