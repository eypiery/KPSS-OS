/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `study.session.state.changed` payload: the learner, the session id and either its complete state (`deleted: false`) or `state: null` (`deleted: true`). Emitted on `learning_fact_stream` NEXT TO (never instead of) the existing `study.session.changed` / `study.session.completed` facts on their own stream, which stay untouched for read-api. `state` is `null` iff `deleted`.
public final class StudySessionStateChangedPayload {
    // required — Owning learner (the row's `user_id`). Equals the envelope `aggregateId`.
    private String userId;
    // required — The `study_sessions` row id.
    private String studySessionId;
    // required — `false` = `state` is the `study_sessions` row's complete state after the write; `true` = the row disappeared (a delete, a cascade or a backup import that replaced the learner's rows) and `state` is `null`.
    private boolean deleted;
    // required
    private StudySessionFactState state;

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

    public StudySessionFactState getState() {
        return state;
    }

    public void setState(StudySessionFactState state) {
        this.state = state;
    }
}
