/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The typed failures, carried as the stable `code` of the repository's canonical error taxonomy. `NOT_FOUND` — no published QuestionVersion with that id. `FORBIDDEN` — the caller is not the allowlisted `content-api` workload (same answer for every other caller). A stored row that fails its own verification is refused by the owner (fail closed, never served).
public enum QuestionBankLearnerQuestionArtifactFailureCode {
    NOTFOUND("NOT_FOUND"),
    FORBIDDEN("FORBIDDEN");

    private final String wireValue;

    QuestionBankLearnerQuestionArtifactFailureCode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static QuestionBankLearnerQuestionArtifactFailureCode fromWire(String value) {
        for (QuestionBankLearnerQuestionArtifactFailureCode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown QuestionBankLearnerQuestionArtifactFailureCode wire value: " + value);
    }
}
