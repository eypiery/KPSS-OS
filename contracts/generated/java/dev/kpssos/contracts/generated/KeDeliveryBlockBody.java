/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The delivery body of a published block. CLOSED; every field required; no `kind` member (the enclosing response carries `artifactKind: block`). The block identity (`artifactId`), version and publish sequence are carried by the enclosing response / artifact (`KeGetContentVersionDeliveryResponse`), not repeated here.
public final class KeDeliveryBlockBody {
    // required — `block.type` of the published block (one of the ratified types the projection delivers).
    private String type;
    // required — The projected body (T9): `assessment` → the closed `KeAssessmentLearnerProjection` (question-delivery.v1) with `edges: []`; `quiz` → the allow-list projection `{quizAssessmentBlockIds, coverage}`; every other delivered type → the published `block_version.body` verbatim, which passed the forbidden key/value scan. Open slot by design (the ratified block bodies are open, Content Spec §1.4); its learner safety is the value-level scan, never this schema.
    private Object body;

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public Object getBody() {
        return body;
    }

    public void setBody(Object body) {
        this.body = body;
    }
}
