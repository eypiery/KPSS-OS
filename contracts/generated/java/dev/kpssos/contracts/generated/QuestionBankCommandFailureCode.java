/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The closed typed failures of the five question-bank commands (every failure writes nothing). VALIDATION_FAILED — a malformed request or draft. QUESTION_NOT_FOUND — no such question. QUESTION_ALREADY_EXISTS — the create's `questionId` is taken. ROLE_NOT_GRANTED — the actor lacks the command's Question Bank role (author: create / revise / submit; reviewer: review; release_manager: publish) in the append-only role log. ILLEGAL_TRANSITION — the question's status does not allow the command. STALE_STATE — the request names a revision that is not the latest one, or a concurrent command moved the status first (compare-and-set lost). FOUR_EYES_VIOLATION — the reviewer authored the reviewed revision. REVIEW_APPROVAL_MISSING — publish found no `approve` review of the revision by someone other than its author (the W2-9 four-eyes-before-publish invariant). CONCEPT_NOT_USABLE — a concept id is not USABLE (or none was given for an AUTHORED question, T9). CONCEPT_USABILITY_UNAVAILABLE — the concept usability query is not ready (SHADOW_NOT_READY); nothing is treated as usable. EXAM_MAPPING_INVALID — an exam version is unknown or does not contain the mapped curriculum subject.
public enum QuestionBankCommandFailureCode {
    VALIDATIONFAILED("VALIDATION_FAILED"),
    QUESTIONNOTFOUND("QUESTION_NOT_FOUND"),
    QUESTIONALREADYEXISTS("QUESTION_ALREADY_EXISTS"),
    ROLENOTGRANTED("ROLE_NOT_GRANTED"),
    ILLEGALTRANSITION("ILLEGAL_TRANSITION"),
    STALESTATE("STALE_STATE"),
    FOUREYESVIOLATION("FOUR_EYES_VIOLATION"),
    REVIEWAPPROVALMISSING("REVIEW_APPROVAL_MISSING"),
    CONCEPTNOTUSABLE("CONCEPT_NOT_USABLE"),
    CONCEPTUSABILITYUNAVAILABLE("CONCEPT_USABILITY_UNAVAILABLE"),
    EXAMMAPPINGINVALID("EXAM_MAPPING_INVALID");

    private final String wireValue;

    QuestionBankCommandFailureCode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static QuestionBankCommandFailureCode fromWire(String value) {
        for (QuestionBankCommandFailureCode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown QuestionBankCommandFailureCode wire value: " + value);
    }
}
