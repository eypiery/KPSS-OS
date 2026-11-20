/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The server-derived scope of the invocation: the authenticated learner and, when resolved, the Preparation. Both keys are required; `preparationId` is `null` when no Preparation is resolved.
public final class AiToolInvocationScope {
    // required — The authenticated learner (from the service-authenticated request context, never from the model).
    private String userId;
    // required, nullable — The learner's resolved Preparation, or `null` when none is resolved.
    private String preparationId;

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
}
