/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The result of ONE subject of a practice exam (`exam_subject_results` row). CLOSED (`additionalProperties: false`): deliberately NOT carried — the row id, the owning user / exam ids (the enclosing exam carries them), `created_at`, `updated_at` and any other column.
public final class AssessmentExamSubjectResult {
    // required — The subject identifier (`exam_subject_results.subject_id`, VARCHAR(128)), 1–128 characters (Unicode code points).
    private String subjectId;
    // required — Correct answers (`correct`, SMALLINT, CHECK >= 0).
    private long correct;
    // required — Wrong answers (`wrong`, SMALLINT, CHECK >= 0).
    private long wrong;
    // required — Blank answers (`blank`, SMALLINT, CHECK >= 0).
    private long blank;
    // required — The net score (`net`, NUMERIC(5,2)) as a JSON number with at most two decimals, −999.99..999.99. `multipleOf: 0.01` on binary floating point is necessarily checked with a tolerance by schema validators; the hand-written predicate applies the exact rule (the value is the nearest double of a decimal with at most two fraction digits, e.g. `Number("12.25")`).
    private double net;

    public String getSubjectId() {
        return subjectId;
    }

    public void setSubjectId(String subjectId) {
        this.subjectId = subjectId;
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
