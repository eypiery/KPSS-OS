/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// What ONE committed Core KE op did. `input`, `generated` and `effects` together let Spring replay the op deterministically and prove parity.
public final class KeLegacyMutationPayload {
    // required
    private KeAuthoringOp op;
    // required
    private KeLegacyMutationActor actor;
    // required — REQUIRED JSON object: the op's validated input exactly as the Core service accepted it (op-specific; the per-op shapes are pinned by the Core fact materializer src/application/ke-authoring-facts.ts, W5-D1/D2, and its golden fixtures). Never carries a secret or a credential.
    private Object input;
    // required — REQUIRED JSON object: every value Core generated or observed for the op — each generated id, each `created_at` / `updated_at` written, the sequence values, and the CAS-observed prior state the op asserted. Spring uses these verbatim and never generates its own.
    private Object generated;
    // required — Every KE row the op inserted, updated or deleted (at least one — every listed op writes), sorted by (`table` in `KeAuthoringTable` order, then `key` by UTF-16 code units), at most one entry per (`table`, `key`).
    private java.util.List<KeLegacyMutationEffect> effects;
    // optional — Present iff the op PUBLISHED an artifact (lifecycle `approved→published`, `block.promote_update_version`, `fact_node.promote_version`). Absent otherwise.
    private KeLegacyMutationPublication publication;
    // optional — Present iff the op wrote `validation_result` rows (`validation.run`, `review.assert_exit`): those rows, in `seq` order. Spring stores them as evidence (the validation engine is not ported in Wave 5).
    private java.util.List<KeLegacyValidationResult> validationResults;

    public KeAuthoringOp getOp() {
        return op;
    }

    public void setOp(KeAuthoringOp op) {
        this.op = op;
    }

    public KeLegacyMutationActor getActor() {
        return actor;
    }

    public void setActor(KeLegacyMutationActor actor) {
        this.actor = actor;
    }

    public Object getInput() {
        return input;
    }

    public void setInput(Object input) {
        this.input = input;
    }

    public Object getGenerated() {
        return generated;
    }

    public void setGenerated(Object generated) {
        this.generated = generated;
    }

    public java.util.List<KeLegacyMutationEffect> getEffects() {
        return effects;
    }

    public void setEffects(java.util.List<KeLegacyMutationEffect> effects) {
        this.effects = effects;
    }

    public KeLegacyMutationPublication getPublication() {
        return publication;
    }

    public void setPublication(KeLegacyMutationPublication publication) {
        this.publication = publication;
    }

    public java.util.List<KeLegacyValidationResult> getValidationResults() {
        return validationResults;
    }

    public void setValidationResults(java.util.List<KeLegacyValidationResult> validationResults) {
        this.validationResults = validationResults;
    }
}
