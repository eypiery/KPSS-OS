/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One Core `validation_result` row written by the op, carried verbatim as evidence.
public final class KeLegacyValidationResult {
    // required — `validation_result.id`.
    private String id;
    // required — `validation_result.seq` (identity column — the Core 'latest result' order key).
    private long seq;
    // required — `validation_result.entity_ref` (Core entity-ref text).
    private String entityRef;
    // required, nullable — `validation_result.version` (nullable since Core migration 0012).
    private String version;
    // required
    private KeValidationResultKind overall;
    // required — `validation_result.violated_codes`, in stored order.
    private java.util.List<String> violatedCodes;
    // required — `validation_result.loci`, in stored order.
    private java.util.List<String> loci;
    // required — `validation_result.registry_version`.
    private String registryVersion;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public long getSeq() {
        return seq;
    }

    public void setSeq(long seq) {
        this.seq = seq;
    }

    public String getEntityRef() {
        return entityRef;
    }

    public void setEntityRef(String entityRef) {
        this.entityRef = entityRef;
    }

    public String getVersion() {
        return version;
    }

    public void setVersion(String version) {
        this.version = version;
    }

    public KeValidationResultKind getOverall() {
        return overall;
    }

    public void setOverall(KeValidationResultKind overall) {
        this.overall = overall;
    }

    public java.util.List<String> getViolatedCodes() {
        return violatedCodes;
    }

    public void setViolatedCodes(java.util.List<String> violatedCodes) {
        this.violatedCodes = violatedCodes;
    }

    public java.util.List<String> getLoci() {
        return loci;
    }

    public void setLoci(java.util.List<String> loci) {
        this.loci = loci;
    }

    public String getRegistryVersion() {
        return registryVersion;
    }

    public void setRegistryVersion(String registryVersion) {
        this.registryVersion = registryVersion;
    }
}
