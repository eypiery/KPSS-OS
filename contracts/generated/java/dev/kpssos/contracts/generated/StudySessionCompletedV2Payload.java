/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Bounded payload: stable identifiers only (§C9.1). Field NAMES are unchanged from v1 (`subjectId` / `topicId`, matching the live Progress HTTP/service contract); the VALUE domain is the breaking change — `subjectId` / `topicId` are canonical `@kpss/curriculum` string keys, and `topicId` is REQUIRED non-null.
public final class StudySessionCompletedV2Payload {
    // required — The `progress-api` `study_sessions` row id.
    private String studySessionId;
    // required — Owning learner (verified sub).
    private String userId;
    // required — Subject the session was logged against — a canonical `@kpss/curriculum` subject key (`progress-api` `study_sessions.subject_id`, `VARCHAR(128) NOT NULL`), e.g. "matematik". NOT a UUID.
    private String subjectId;
    // required — Topic the session was logged against — a canonical `@kpss/curriculum` topic key (`progress-api` `study_sessions.topic_id`, `VARCHAR(128) NOT NULL`), e.g. "paragraf". REQUIRED non-null in v2 (v1's nullable UUID was the Core shape). NOT a UUID.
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
