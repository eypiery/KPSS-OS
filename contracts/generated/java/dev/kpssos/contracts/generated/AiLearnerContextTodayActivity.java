/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Today's study activity — the legacy `todayQuestions` / `todayStudyMinutes` of progress `ai-context` (sums over the learner's sessions dated `today`, same rounding).
public final class AiLearnerContextTodayActivity {
    // required — Questions solved today (legacy Σ `question_count`).
    private long questions;
    // required — Study minutes today (legacy Σ `duration_min`).
    private long studyMinutes;

    public long getQuestions() {
        return questions;
    }

    public void setQuestions(long questions) {
        this.questions = questions;
    }

    public long getStudyMinutes() {
        return studyMinutes;
    }

    public void setStudyMinutes(long studyMinutes) {
        this.studyMinutes = studyMinutes;
    }
}
