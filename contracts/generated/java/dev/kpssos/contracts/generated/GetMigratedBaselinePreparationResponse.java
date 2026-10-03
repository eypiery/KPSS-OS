/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The identity and provenance of the learner's migrated baseline Preparation — nothing else. It deliberately carries no full Preparation, no selected pointer, no ExamVersion/CurriculumVersion pins, no timestamps and no migration metadata: the consumer needs the attribution key and proof that it is the baseline, no more. A consumer that later needs pins reads them through an owner contract, not from this response.
public final class GetMigratedBaselinePreparationResponse {
    // required — The learner this answer belongs to (echo of the request) — lets a consumer assert it never mixed two answers up.
    private String userId;
    // required — The persisted `preparationId` of the learner's migrated baseline Preparation, exactly as the Preparation owner holds it. A consumer MUST treat it as an opaque identifier and MUST NOT recompute or validate it by re-deriving it.
    private String preparationId;
    // required
    private MigratedBaselinePreparationOrigin origin;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getPreparationId() {
        return preparationId;
    }

    public void setPreparationId(String preparationId) {
        this.preparationId = preparationId;
    }

    public MigratedBaselinePreparationOrigin getOrigin() {
        return origin;
    }

    public void setOrigin(MigratedBaselinePreparationOrigin origin) {
        this.origin = origin;
    }
}
