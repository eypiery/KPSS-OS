/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Bounded payload: stable identifiers only (§C9.1). Field shape matches the trigger's jsonb_build_object exactly.
public final class StudySessionCompletedPayload {
    // required — The study_sessions row id.
    private String studySessionId;
    // required — Owning learner (verified sub).
    private String userId;
    // required — Subject the session was logged against (study_sessions.subject_id, NOT NULL).
    private String subjectId;
    // required, nullable — Topic the session was logged against (study_sessions.topic_id is nullable).
    private String topicId;

    public String getStudySessionId() {
        return studySessionId;
    }

    public void setStudySessionId(String studySessionId) {
        this.studySessionId = studySessionId;
    }

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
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
}
