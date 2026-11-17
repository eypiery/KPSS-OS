/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The evidence the finalization is computed from. Its canonical JSON (keys sorted recursively, array order preserved) is the input of `evidenceDigest`. CLOSED.
public final class GameCoreFinalizeEvidence {
    // required — The answers in ANSWER ORDER (array order is significant: combo scoring depends on it). At most 200. Every `itemId` occurs at most once (enforced by the runtime predicate and the owner; JSON Schema rejects only an exact duplicate answer).
    private java.util.List<GameCoreFinalizeEvidenceAnswer> answers;

    public java.util.List<GameCoreFinalizeEvidenceAnswer> getAnswers() {
        return answers;
    }

    public void setAnswers(java.util.List<GameCoreFinalizeEvidenceAnswer> answers) {
        this.answers = answers;
    }
}
