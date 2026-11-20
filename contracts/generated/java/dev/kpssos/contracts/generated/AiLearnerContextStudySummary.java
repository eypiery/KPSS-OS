/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The legacy recent study summary of progress `ai-context`: ALL-TIME sums over every session of the learner (no date window), labelled `periodDays: 14` exactly as Core labels them (D-W10-19). `successRatePercentage` is derived by the consumer, not carried.
public final class AiLearnerContextStudySummary {
    // required — Legacy label (`AI_COACH_CONTEXT_DAYS`); the sums are all-time. Always 14.
    private long periodDays;
    // required — All-time questions (legacy Σ `question_count`).
    private long totalQuestions;
    // required — All-time correct answers COUNT (legacy Σ `correct`). A count, never an answer key.
    private long correct;
    // required — All-time wrong answers count (legacy Σ `wrong`).
    private long wrong;
    // required — All-time blank answers count (legacy Σ `blank`).
    private long blank;
    // required — All-time study minutes (legacy Σ `duration_min`).
    private long studyMinutes;

    public long getPeriodDays() {
        return periodDays;
    }

    public void setPeriodDays(long periodDays) {
        this.periodDays = periodDays;
    }

    public long getTotalQuestions() {
        return totalQuestions;
    }

    public void setTotalQuestions(long totalQuestions) {
        this.totalQuestions = totalQuestions;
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

    public long getStudyMinutes() {
        return studyMinutes;
    }

    public void setStudyMinutes(long studyMinutes) {
        this.studyMinutes = studyMinutes;
    }
}
