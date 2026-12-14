/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The graded tally of one Question Bank subject of the attempt (T6).
public final class AssessmentAttemptCompletedSection {
    // required — The Question Bank subject wire value.
    private QuestionBankSubject subject;
    // required — Questions of the subject graded CORRECT.
    private long correct;
    // required — Questions of the subject graded WRONG.
    private long wrong;
    // required — Questions of the subject graded BLANK.
    private long blank;
    // required — `correct - wrong / wrongAnswersPerDeduction` of the pinned scoring policy, exact at scale 2, as a JSON number with at most two decimals.
    private double net;

    public QuestionBankSubject getSubject() {
        return subject;
    }

    public void setSubject(QuestionBankSubject subject) {
        this.subject = subject;
    }

    public long getCorrect() {
        return correct;
    }

    public void setCorrect(long correct) {
        this.correct = correct;
    }

    public long getWrong() {
        return wrong;
    }

    public void setWrong(long wrong) {
        this.wrong = wrong;
    }

    public long getBlank() {
        return blank;
    }

    public void setBlank(long blank) {
        this.blank = blank;
    }

    public double getNet() {
        return net;
    }

    public void setNet(double net) {
        this.net = net;
    }
}
