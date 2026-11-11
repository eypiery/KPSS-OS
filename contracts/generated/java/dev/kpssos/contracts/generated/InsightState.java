/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The `insight.changed` payload: EXACTLY ONE of a LIVE insight state (`deleted: false`, every field present — `InsightLiveState`) or a TOMBSTONE (`deleted: true`, only `userId`, `insightId` and `deleted` — `InsightTombstone`). The `properties` below are the union of both shapes (so every language target renders one flat record whose live-only fields are optional); the `oneOf` is the authoritative rule: a live state missing a field, a tombstone carrying any live field, `deleted` of any other type and any undeclared key are all rejected.
public final class InsightState {
    // required — Owning learner (`insights.user_id`). Equals the envelope `aggregateId`; never changes for a given `insightId`.
    private String userId;
    // required — The `analytics-api` `insights` row id.
    private String insightId;
    // required — `false` = the insight's complete live state; `true` = TOMBSTONE (the insight was removed; only `userId`, `insightId` and `deleted` are present).
    private boolean deleted;
    // optional — Live only. The insight type (`insights.type`).
    private InsightType type;
    // optional — Live only. The insight severity (`insights.severity`).
    private InsightSeverity severity;
    // optional — Live only. The insight status (`insights.status`).
    private InsightStatus status;
    // optional — Live only. The display title (`insights.title`, TEXT), 1–200 characters (Unicode code points). A stored title longer than 200 code points is truncated to its first 200 on the wire and an empty one is replaced by a placeholder (the owner's row is unchanged).
    private String title;
    // optional — Live only. The display body (`insights.body`, TEXT), 1–2000 characters (Unicode code points). A stored body longer than 2000 code points is truncated to its first 2000 on the wire and an empty one is replaced by a placeholder (the owner's row is unchanged).
    private String body;
    // optional, nullable — Live only. Canonical `@kpss/curriculum` subject key (`insights.subject_id`, TEXT), or `null` when the insight has none. A stored key longer than 128 code points is carried as `null` (a truncated key would name a different subject).
    private String subjectId;
    // optional, nullable — Live only. Canonical `@kpss/curriculum` topic key (`insights.topic_id`, TEXT), or `null` when the insight has none. A stored key longer than 128 code points is carried as `null`.
    private String topicId;
    // optional — Live only. The insight's creation instant (`insights.created_at`) as an RFC 3339 UTC timestamp (`Z`, up to microsecond precision) — the snapshot ordering key.
    private String createdAt;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getInsightId() {
        return insightId;
    }

    public void setInsightId(String insightId) {
        this.insightId = insightId;
    }

    public boolean getDeleted() {
        return deleted;
    }

    public void setDeleted(boolean deleted) {
        this.deleted = deleted;
    }

    public InsightType getType() {
        return type;
    }

    public void setType(InsightType type) {
        this.type = type;
    }

    public InsightSeverity getSeverity() {
        return severity;
    }

    public void setSeverity(InsightSeverity severity) {
        this.severity = severity;
    }

    public InsightStatus getStatus() {
        return status;
    }

    public void setStatus(InsightStatus status) {
        this.status = status;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getBody() {
        return body;
    }

    public void setBody(String body) {
        this.body = body;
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

    public String getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(String createdAt) {
        this.createdAt = createdAt;
    }
}
