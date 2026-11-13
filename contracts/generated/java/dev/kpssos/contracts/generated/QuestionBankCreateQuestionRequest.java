/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The new question: its caller-supplied identity, its subject, its two owners (fixed at creation; V017) and its first draft.
public final class QuestionBankCreateQuestionRequest {
    // required — The question identity (caller-supplied, so a retried create can never mint a second question).
    private String questionId;
    // required
    private QuestionBankSubject subject;
    // required — The unit owner (a plain user id, never a foreign key).
    private String unitOwnerId;
    // required — The domain owner (a plain user id, never a foreign key).
    private String domainOwnerId;
    // required
    private QuestionBankDraft draft;

    public String getQuestionId() {
        return questionId;
    }

    public void setQuestionId(String questionId) {
        this.questionId = questionId;
    }

    public QuestionBankSubject getSubject() {
        return subject;
    }

    public void setSubject(QuestionBankSubject subject) {
        this.subject = subject;
    }

    public String getUnitOwnerId() {
        return unitOwnerId;
    }

    public void setUnitOwnerId(String unitOwnerId) {
        this.unitOwnerId = unitOwnerId;
    }

    public String getDomainOwnerId() {
        return domainOwnerId;
    }

    public void setDomainOwnerId(String domainOwnerId) {
        this.domainOwnerId = domainOwnerId;
    }

    public QuestionBankDraft getDraft() {
        return draft;
    }

    public void setDraft(QuestionBankDraft draft) {
        this.draft = draft;
    }
}
