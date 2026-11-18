/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The strict enriched-producer shape for `planner.program-day.state.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `planner_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
public final class PlannerProgramDayStateChangedEvent {
    // required — Unique event identifier (UUID) for deduplication and idempotency (§C9 event_id).
    private String eventId;
    // required
    private PlannerProgramDayStateChangedEventType type;
    // required
    private String version;
    // required — When the fact happened (committing transaction time), ISO-8601 UTC (§C9 occurred_at).
    private String occurredAt;
    // required — Legacy correlation seed, bounded for this new producer (planner-api stamps it equal to `correlationId`).
    private String traceId;
    // required — The producing service identity ("kpss-planner-api"); bounded so the envelope size is bounded.
    private String producer;
    // required
    private PlannerProgramDayStateChangedPayload payload;
    // required — New producer — REQUIRED, strict bounded LineageId (§O10). Every fact of one Planner write shares one correlationId (the one of that write's `planner.day.changed` facts).
    private String correlationId;
    // required, nullable — New producer — REQUIRED key; `null` only at a genuine root. NEVER equal to `eventId` or `correlationId` (§O10).
    private String causationId;
    // required
    private LearnerPlannerFactsAggregateType aggregateType;
    // required — New producer — REQUIRED (§C9 aggregate_id; the §C10 ordering / partition key). The learner's user id; it always equals `payload.userId` (a cross-field rule JSON Schema cannot express: the materializer and the consumer assert it).
    private String aggregateId;
    // required — REQUIRED (§C9 aggregate_version / §C10 stream_sequence). The learner's `planner_fact_stream` sequence, allocated in the same local transaction as the legacy write (upsert-then-lock, always AFTER the `planner_stream` lock): a learner's first committed fact is 1, every further fact exactly the previous value + 1 across BOTH Planner fact types, and a rolled-back write consumes nothing. Ordering, idempotency (<= last applied is a duplicate) and gap detection (> last applied + 1 is a GAP) use it.
    private long aggregateVersion;
    // optional — M9.2 — W3C Trace Context of the producing span (§C9 trace context / §O4 / §O9). The consumer starts a NEW trace linked to this span; business lineage travels via correlationId/causationId, not one giant trace.
    private String traceparent;
    // optional — M9.2 — opaque W3C `tracestate`, carried through UNCHANGED (§O4).
    private String tracestate;

    public String getEventId() {
        return eventId;
    }

    public void setEventId(String eventId) {
        this.eventId = eventId;
    }

    public PlannerProgramDayStateChangedEventType getType() {
        return type;
    }

    public void setType(PlannerProgramDayStateChangedEventType type) {
        this.type = type;
    }

    public String getVersion() {
        return version;
    }

    public void setVersion(String version) {
        this.version = version;
    }

    public String getOccurredAt() {
        return occurredAt;
    }

    public void setOccurredAt(String occurredAt) {
        this.occurredAt = occurredAt;
    }

    public String getTraceId() {
        return traceId;
    }

    public void setTraceId(String traceId) {
        this.traceId = traceId;
    }

    public String getProducer() {
        return producer;
    }

    public void setProducer(String producer) {
        this.producer = producer;
    }

    public PlannerProgramDayStateChangedPayload getPayload() {
        return payload;
    }

    public void setPayload(PlannerProgramDayStateChangedPayload payload) {
        this.payload = payload;
    }

    public String getCorrelationId() {
        return correlationId;
    }

    public void setCorrelationId(String correlationId) {
        this.correlationId = correlationId;
    }

    public String getCausationId() {
        return causationId;
    }

    public void setCausationId(String causationId) {
        this.causationId = causationId;
    }

    public LearnerPlannerFactsAggregateType getAggregateType() {
        return aggregateType;
    }

    public void setAggregateType(LearnerPlannerFactsAggregateType aggregateType) {
        this.aggregateType = aggregateType;
    }

    public String getAggregateId() {
        return aggregateId;
    }

    public void setAggregateId(String aggregateId) {
        this.aggregateId = aggregateId;
    }

    public long getAggregateVersion() {
        return aggregateVersion;
    }

    public void setAggregateVersion(long aggregateVersion) {
        this.aggregateVersion = aggregateVersion;
    }

    public String getTraceparent() {
        return traceparent;
    }

    public void setTraceparent(String traceparent) {
        this.traceparent = traceparent;
    }

    public String getTracestate() {
        return tracestate;
    }

    public void setTracestate(String tracestate) {
        this.tracestate = tracestate;
    }
}
