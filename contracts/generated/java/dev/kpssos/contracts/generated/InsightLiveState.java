/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The COMPLETE projection-relevant authoritative state of ONE live insight of a learner AFTER a committed write. It is the live `insight.changed` payload and, unchanged, one `analytics.getInsightSnapshot` insight. CLOSED (`additionalProperties: false`): deliberately NOT carried — `rule_key`, `dedupe_key`, `updated_at`, any other column and any Preparation data.
public final class InsightLiveState {
    // required — Owning learner (`insights.user_id`).
    private String userId;
    // required — The `analytics-api` `insights` row id.
    private String insightId;
    // required — Always `false` for a live state.
    private boolean deleted;
    // required — The insight type (`insights.type`).
    private InsightType type;
    // required — The insight severity (`insights.severity`).
    private InsightSeverity severity;
    // required — The insight status (`insights.status`).
    private InsightStatus status;
    // required — The display title (`insights.title`, TEXT), 1–200 characters (Unicode code points). A stored title longer than 200 code points is truncated to its first 200 on the wire and an empty one is replaced by a placeholder (the owner's row is unchanged).
    private String title;
    // required — The display body (`insights.body`, TEXT), 1–2000 characters (Unicode code points). A stored body longer than 2000 code points is truncated to its first 2000 on the wire and an empty one is replaced by a placeholder (the owner's row is unchanged).
    private String body;
    // required, nullable — Canonical `@kpss/curriculum` subject key (`insights.subject_id`, TEXT), or `null` when the insight has none. A stored key longer than 128 code points is carried as `null` (a truncated key would name a different subject).
    private String subjectId;
    // required, nullable — Canonical `@kpss/curriculum` topic key (`insights.topic_id`, TEXT), or `null` when the insight has none. A stored key longer than 128 code points is carried as `null`.
    private String topicId;
    // required — The insight's creation instant (`insights.created_at`) as an RFC 3339 UTC timestamp (`Z`, up to microsecond precision) — the snapshot ordering key.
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
