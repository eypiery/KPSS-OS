/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The COMPLETE projection-relevant authoritative state of ONE study session AFTER a committed mutation, plus its removal flag. `deleted=false`: the session exists and has exactly this state. `deleted=true`: the session no longer exists and the state fields carry the session's LAST authoritative projection-relevant state immediately before the removal (so a consumer needs no prior state to apply it). The field set is exactly the one a `progress.getStudySessionSnapshot` item carries. Deliberately NOT carried: the planner task link, the free-text source, the creation timestamp, any other column and any Preparation data.
public final class StudySessionChangedPayload {
    // required — Owning learner (verified sub). Equals the envelope `aggregateId`; never changes for a given `studySessionId`.
    private String userId;
    // required — The `progress-api` `study_sessions` row id.
    private String studySessionId;
    // required — `true` when the mutation removed the session; the remaining fields then carry its last state.
    private boolean deleted;
    // required — The study date of the session (`study_sessions.date`) — the date the learner studied, which may be back-dated; NOT the time the row was written.
    private String date;
    // required — Canonical `@kpss/curriculum` subject key (`study_sessions.subject_id`). NOT a UUID.
    private String subjectId;
    // required — Canonical `@kpss/curriculum` topic key (`study_sessions.topic_id`). REQUIRED, never null. NOT a UUID.
    private String topicId;
    // required — Total questions in the session (`study_sessions.question_count`, SMALLINT). Always equals correct + wrong + blank.
    private long questionCount;
    // required — Correct answers (`study_sessions.correct`).
    private long correct;
    // required — Wrong answers (`study_sessions.wrong`).
    private long wrong;
    // required — Blank answers (`study_sessions.blank`).
    private long blank;
    // required, nullable — Study duration in minutes (`study_sessions.duration_min`, SMALLINT nullable). `null` only when the authoritative row has no duration.
    private Long durationMin;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getStudySessionId() {
        return studySessionId;
    }

    public void setStudySessionId(String studySessionId) {
        this.studySessionId = studySessionId;
    }

    public boolean getDeleted() {
        return deleted;
    }

    public void setDeleted(boolean deleted) {
        this.deleted = deleted;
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
