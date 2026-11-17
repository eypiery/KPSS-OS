/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Where the generation's content came from. CLOSED; both fields required.
public final class DeliveryManifestSources {
    // required, nullable — The legacy study-content `revision` (`getContentVersion().revision`, e.g. `rev-c46701e1`) the baseline artifacts were built from; carried forward unchanged by MATERIALIZED generations. Provenance only — never a cache key (C8).
    private String studyContentRevision;
    // required — The materializer's backbone read cursor, sealed INSIDE the manifest (T4: a crash re-reads from the last sealed generation; no cursor table); `null` for g0 (nothing read yet).
    private Object backbone;

    public String getStudyContentRevision() {
        return studyContentRevision;
    }

    public void setStudyContentRevision(String studyContentRevision) {
        this.studyContentRevision = studyContentRevision;
    }

    public Object getBackbone() {
        return backbone;
    }

    public void setBackbone(Object backbone) {
        this.backbone = backbone;
    }
}
