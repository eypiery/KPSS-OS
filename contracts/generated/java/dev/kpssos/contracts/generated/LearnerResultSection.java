/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The graded tally of one Question Bank subject of a submitted attempt (T6).
public final class LearnerResultSection {
    // required — The Question Bank subject wire value the section tallies.
    private QuestionBankSubject subject;
    // required — Questions answered with the keyed option.
    private long rightCount;
    // required — Questions answered with another option.
    private long wrongCount;
    // required — Questions left blank.
    private long blankCount;
    // required — `rightCount - wrongCount / wrongAnswersPerDeduction` of the pinned scoring policy, exact at scale 2, as a JSON number with at most two decimals.
    private double net;

    public QuestionBankSubject getSubject() {
        return subject;
    }

    public void setSubject(QuestionBankSubject subject) {
        this.subject = subject;
    }

    public long getRightCount() {
        return rightCount;
    }

    public void setRightCount(long rightCount) {
        this.rightCount = rightCount;
    }

    public long getWrongCount() {
        return wrongCount;
    }

    public void setWrongCount(long wrongCount) {
        this.wrongCount = wrongCount;
    }

    public long getBlankCount() {
        return blankCount;
    }

    public void setBlankCount(long blankCount) {
        this.blankCount = blankCount;
    }

    public double getNet() {
        return net;
    }

    public void setNet(double net) {
        this.net = net;
    }
}
