/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift.
 */

// KpssNeutralContracts.java

package dev.kpssos.contracts.generated;

public class KpssNeutralContracts {
    private EventEnvelope eventEnvelope;
    private GetDueReviewsSummaryRequest getDueReviewsSummaryRequest;
    private GetDueReviewsSummaryResponse getDueReviewsSummaryResponse;
    private SrItem srItem;
    private StudySessionCompletedEvent studySessionCompletedEvent;
    private SubmitSrReviewRequest submitSrReviewRequest;
    private SubmitSrReviewResponse submitSrReviewResponse;

    public EventEnvelope getEventEnvelope() { return eventEnvelope; }
    public void setEventEnvelope(EventEnvelope value) { this.eventEnvelope = value; }

    public GetDueReviewsSummaryRequest getGetDueReviewsSummaryRequest() { return getDueReviewsSummaryRequest; }
    public void setGetDueReviewsSummaryRequest(GetDueReviewsSummaryRequest value) { this.getDueReviewsSummaryRequest = value; }

    public GetDueReviewsSummaryResponse getGetDueReviewsSummaryResponse() { return getDueReviewsSummaryResponse; }
    public void setGetDueReviewsSummaryResponse(GetDueReviewsSummaryResponse value) { this.getDueReviewsSummaryResponse = value; }

    public SrItem getSrItem() { return srItem; }
    public void setSrItem(SrItem value) { this.srItem = value; }

    public StudySessionCompletedEvent getStudySessionCompletedEvent() { return studySessionCompletedEvent; }
    public void setStudySessionCompletedEvent(StudySessionCompletedEvent value) { this.studySessionCompletedEvent = value; }

    public SubmitSrReviewRequest getSubmitSrReviewRequest() { return submitSrReviewRequest; }
    public void setSubmitSrReviewRequest(SubmitSrReviewRequest value) { this.submitSrReviewRequest = value; }

    public SubmitSrReviewResponse getSubmitSrReviewResponse() { return submitSrReviewResponse; }
    public void setSubmitSrReviewResponse(SubmitSrReviewResponse value) { this.submitSrReviewResponse = value; }
}

// EventEnvelope.java

package dev.kpssos.contracts.generated;

public class EventEnvelope {
    private String eventId;
    private String occurredAt;
    private Object payload;
    private String producer;
    private String traceId;
    private String type;
    private String version;

    public String getEventId() { return eventId; }
    public void setEventId(String value) { this.eventId = value; }

    public String getOccurredAt() { return occurredAt; }
    public void setOccurredAt(String value) { this.occurredAt = value; }

    public Object getPayload() { return payload; }
    public void setPayload(Object value) { this.payload = value; }

    public String getProducer() { return producer; }
    public void setProducer(String value) { this.producer = value; }

    public String getTraceId() { return traceId; }
    public void setTraceId(String value) { this.traceId = value; }

    public String getType() { return type; }
    public void setType(String value) { this.type = value; }

    public String getVersion() { return version; }
    public void setVersion(String value) { this.version = value; }
}

// GetDueReviewsSummaryRequest.java

package dev.kpssos.contracts.generated;

public class GetDueReviewsSummaryRequest {
    private String today;

    public String getToday() { return today; }
    public void setToday(String value) { this.today = value; }
}

// GetDueReviewsSummaryResponse.java

package dev.kpssos.contracts.generated;

import java.util.List;

public class GetDueReviewsSummaryResponse {
    private long dueTodayCount;
    private List<SrItem> items;
    private long overdueCount;
    private long totalActiveCount;

    public long getDueTodayCount() { return dueTodayCount; }
    public void setDueTodayCount(long value) { this.dueTodayCount = value; }

    public List<SrItem> getItems() { return items; }
    public void setItems(List<SrItem> value) { this.items = value; }

    public long getOverdueCount() { return overdueCount; }
    public void setOverdueCount(long value) { this.overdueCount = value; }

    public long getTotalActiveCount() { return totalActiveCount; }
    public void setTotalActiveCount(long value) { this.totalActiveCount = value; }
}

// SrItem.java

package dev.kpssos.contracts.generated;

public class SrItem {
    private String createdAt;
    private long currentStep;
    private String id;
    private long lapseCount;
    private String nextReviewDate;
    private SrRefType refType;
    private SrItemStatus status;
    private String topicId;
    private String userId;
    private String wrongAnswerId;

    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String value) { this.createdAt = value; }

    public long getCurrentStep() { return currentStep; }
    public void setCurrentStep(long value) { this.currentStep = value; }

    public String getid() { return id; }
    public void setid(String value) { this.id = value; }

    public long getLapseCount() { return lapseCount; }
    public void setLapseCount(long value) { this.lapseCount = value; }

    public String getNextReviewDate() { return nextReviewDate; }
    public void setNextReviewDate(String value) { this.nextReviewDate = value; }

    public SrRefType getRefType() { return refType; }
    public void setRefType(SrRefType value) { this.refType = value; }

    public SrItemStatus getStatus() { return status; }
    public void setStatus(SrItemStatus value) { this.status = value; }

    public String getTopicId() { return topicId; }
    public void setTopicId(String value) { this.topicId = value; }

    public String getUserId() { return userId; }
    public void setUserId(String value) { this.userId = value; }

    public String getWrongAnswerId() { return wrongAnswerId; }
    public void setWrongAnswerId(String value) { this.wrongAnswerId = value; }
}

// SrRefType.java

package dev.kpssos.contracts.generated;

import java.io.IOException;

public enum SrRefType {
    KONU, YANLIS;

    public String toValue() {
        switch (this) {
            case KONU: return "konu";
            case YANLIS: return "yanlis";
        }
        return null;
    }

    public static SrRefType forValue(String value) throws IOException {
        if (value.equals("konu")) return KONU;
        if (value.equals("yanlis")) return YANLIS;
        throw new IOException("Cannot deserialize SrRefType");
    }
}

// SrItemStatus.java

package dev.kpssos.contracts.generated;

import java.io.IOException;

public enum SrItemStatus {
    AKTIF, DONDURULDU, KALICI;

    public String toValue() {
        switch (this) {
            case AKTIF: return "aktif";
            case DONDURULDU: return "donduruldu";
            case KALICI: return "kalici";
        }
        return null;
    }

    public static SrItemStatus forValue(String value) throws IOException {
        if (value.equals("aktif")) return AKTIF;
        if (value.equals("donduruldu")) return DONDURULDU;
        if (value.equals("kalici")) return KALICI;
        throw new IOException("Cannot deserialize SrItemStatus");
    }
}

// StudySessionCompletedEvent.java

package dev.kpssos.contracts.generated;

public class StudySessionCompletedEvent {
    private String eventId;
    private String occurredAt;
    private StudySessionCompletedPayload payload;
    private String producer;
    private String traceId;
    private StudySessionCompletedEventType type;
    private String version;

    public String getEventId() { return eventId; }
    public void setEventId(String value) { this.eventId = value; }

    public String getOccurredAt() { return occurredAt; }
    public void setOccurredAt(String value) { this.occurredAt = value; }

    public StudySessionCompletedPayload getPayload() { return payload; }
    public void setPayload(StudySessionCompletedPayload value) { this.payload = value; }

    public String getProducer() { return producer; }
    public void setProducer(String value) { this.producer = value; }

    public String getTraceId() { return traceId; }
    public void setTraceId(String value) { this.traceId = value; }

    public StudySessionCompletedEventType getType() { return type; }
    public void setType(StudySessionCompletedEventType value) { this.type = value; }

    public String getVersion() { return version; }
    public void setVersion(String value) { this.version = value; }
}

// StudySessionCompletedPayload.java

package dev.kpssos.contracts.generated;

public class StudySessionCompletedPayload {
    private String studySessionId;
    private String subjectId;
    private String topicId;
    private String userId;

    public String getStudySessionId() { return studySessionId; }
    public void setStudySessionId(String value) { this.studySessionId = value; }

    public String getSubjectId() { return subjectId; }
    public void setSubjectId(String value) { this.subjectId = value; }

    public String getTopicId() { return topicId; }
    public void setTopicId(String value) { this.topicId = value; }

    public String getUserId() { return userId; }
    public void setUserId(String value) { this.userId = value; }
}

// StudySessionCompletedEventType.java

package dev.kpssos.contracts.generated;

import java.io.IOException;

public enum StudySessionCompletedEventType {
    STUDY_SESSION_COMPLETED;

    public String toValue() {
        switch (this) {
            case STUDY_SESSION_COMPLETED: return "study.session.completed";
        }
        return null;
    }

    public static StudySessionCompletedEventType forValue(String value) throws IOException {
        if (value.equals("study.session.completed")) return STUDY_SESSION_COMPLETED;
        throw new IOException("Cannot deserialize StudySessionCompletedEventType");
    }
}

// SubmitSrReviewRequest.java

package dev.kpssos.contracts.generated;

public class SubmitSrReviewRequest {
    private SrReviewResult result;
    private String srItemId;

    public SrReviewResult getResult() { return result; }
    public void setResult(SrReviewResult value) { this.result = value; }

    public String getSrItemId() { return srItemId; }
    public void setSrItemId(String value) { this.srItemId = value; }
}

// SrReviewResult.java

package dev.kpssos.contracts.generated;

import java.io.IOException;

public enum SrReviewResult {
    HATIRLADIM, KISMEN, UNUTTUM;

    public String toValue() {
        switch (this) {
            case HATIRLADIM: return "hatirladim";
            case KISMEN: return "kismen";
            case UNUTTUM: return "unuttum";
        }
        return null;
    }

    public static SrReviewResult forValue(String value) throws IOException {
        if (value.equals("hatirladim")) return HATIRLADIM;
        if (value.equals("kismen")) return KISMEN;
        if (value.equals("unuttum")) return UNUTTUM;
        throw new IOException("Cannot deserialize SrReviewResult");
    }
}

// SubmitSrReviewResponse.java

package dev.kpssos.contracts.generated;

public class SubmitSrReviewResponse {
    private String nextReviewDate;
    private String srItemId;
    private SrStatusAfterReview statusAfter;
    private long stepAfter;
    private long stepBefore;

    public String getNextReviewDate() { return nextReviewDate; }
    public void setNextReviewDate(String value) { this.nextReviewDate = value; }

    public String getSrItemId() { return srItemId; }
    public void setSrItemId(String value) { this.srItemId = value; }

    public SrStatusAfterReview getStatusAfter() { return statusAfter; }
    public void setStatusAfter(SrStatusAfterReview value) { this.statusAfter = value; }

    public long getStepAfter() { return stepAfter; }
    public void setStepAfter(long value) { this.stepAfter = value; }

    public long getStepBefore() { return stepBefore; }
    public void setStepBefore(long value) { this.stepBefore = value; }
}

// SrStatusAfterReview.java

package dev.kpssos.contracts.generated;

import java.io.IOException;

public enum SrStatusAfterReview {
    AKTIF, KALICI;

    public String toValue() {
        switch (this) {
            case AKTIF: return "aktif";
            case KALICI: return "kalici";
        }
        return null;
    }

    public static SrStatusAfterReview forValue(String value) throws IOException {
        if (value.equals("aktif")) return AKTIF;
        if (value.equals("kalici")) return KALICI;
        throw new IOException("Cannot deserialize SrStatusAfterReview");
    }
}
