/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `topic.progress.changed` payload: the learner, the legacy topic key, the producer-defined `cause` and either the row's complete state (`deleted: false`) or `state: null` (`deleted: true`). `state` is `null` iff `deleted` (if/then/else below).
public final class TopicProgressChangedPayload {
    // required — Owning learner (the row's `user_id`). Equals the envelope `aggregateId`.
    private String userId;
    // required — `user_topic_progress.topic_id` (VARCHAR(128)): the legacy topic key, raw (C12, C22). Unique per learner.
    private String topicKey;
    // required — `false` = `state` is the `user_topic_progress` row's complete state after the write; `true` = the row disappeared (a delete, a cascade or a backup import that replaced the learner's rows) and `state` is `null`.
    private boolean deleted;
    // required
    private TopicProgressChangedCause cause;
    // required
    private TopicProgressFactState state;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getTopicKey() {
        return topicKey;
    }

    public void setTopicKey(String topicKey) {
        this.topicKey = topicKey;
    }

    public boolean getDeleted() {
        return deleted;
    }

    public void setDeleted(boolean deleted) {
        this.deleted = deleted;
    }

    public TopicProgressChangedCause getCause() {
        return cause;
    }

    public void setCause(TopicProgressChangedCause cause) {
        this.cause = cause;
    }

    public TopicProgressFactState getState() {
        return state;
    }

    public void setState(TopicProgressFactState state) {
        this.state = state;
    }
}
