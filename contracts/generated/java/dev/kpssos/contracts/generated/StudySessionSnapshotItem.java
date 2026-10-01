/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The projection-relevant authoritative state of one existing study session — exactly the non-deleted `study.session.changed` payload state field set (`studySessionId`, `date`, `subjectId`, `topicId`, `questionCount`, `correct`, `wrong`, `blank`, `durationMin`) without the event-only `userId` / `deleted` fields. No task link, no free-text source, no preparation id.
public final class StudySessionSnapshotItem {
    // required — The `progress-api` `study_sessions` row id.
    private String studySessionId;
    // required — The study date of the session (`study_sessions.date`).
    private String date;
    // required — Canonical `@kpss/curriculum` subject key.
    private String subjectId;
    // required — Canonical `@kpss/curriculum` topic key.
    private String topicId;
    // required — Total questions (= correct + wrong + blank).
    private long questionCount;
    // required — Correct answers.
    private long correct;
    // required — Wrong answers.
    private long wrong;
    // required — Blank answers.
    private long blank;
    // required, nullable — Study duration in minutes, or `null` when the authoritative row has none.
    private Long durationMin;

    public String getStudySessionId() {
        return studySessionId;
    }

    public void setStudySessionId(String studySessionId) {
        this.studySessionId = studySessionId;
    }

    public String getDate() {
        return date;
    }

    public void setDate(String date) {
        this.date = date;
    }

    public String getSubjectId() {
        return subjectId;
    }

    public void setSubjectId(String subjectId) {
        this.subjectId = subjectId;
    }

    public String getTopicId() {
        return topicId;
    }

    public void setTopicId(String topicId) {
        this.topicId = topicId;
    }

    public long getQuestionCount() {
        return questionCount;
    }

    public void setQuestionCount(long questionCount) {
        this.questionCount = questionCount;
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

    public Long getDurationMin() {
        return durationMin;
    }

    public void setDurationMin(Long durationMin) {
        this.durationMin = durationMin;
    }
}
