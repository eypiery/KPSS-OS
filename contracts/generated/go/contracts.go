// AUTO-GENERATED — DO NOT EDIT.
//
// Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
// source in contracts/schema/. Re-run `npm run contracts:generate` after any
// schema change; `npm run contracts:check` fails on drift.

package contracts

type KpssNeutralContracts struct {
	EventEnvelope                EventEnvelope                `json:"eventEnvelope"`
	GetDueReviewsSummaryRequest  GetDueReviewsSummaryRequest  `json:"getDueReviewsSummaryRequest"`
	GetDueReviewsSummaryResponse GetDueReviewsSummaryResponse `json:"getDueReviewsSummaryResponse"`
	SrItem                       SrItem                       `json:"srItem"`
	StudySessionCompletedEvent   StudySessionCompletedEvent   `json:"studySessionCompletedEvent"`
	SubmitSrReviewRequest        SubmitSrReviewRequest        `json:"submitSrReviewRequest"`
	SubmitSrReviewResponse       SubmitSrReviewResponse       `json:"submitSrReviewResponse"`
}

type EventEnvelope struct {
	EventID    string      `json:"eventId"`
	OccurredAt string      `json:"occurredAt"`
	Payload    interface{} `json:"payload"`
	Producer   string      `json:"producer"`
	TraceID    string      `json:"traceId"`
	Type       string      `json:"type"`
	Version    string      `json:"version"`
}

type GetDueReviewsSummaryRequest struct {
	Today *string `json:"today,omitempty"`
}

type GetDueReviewsSummaryResponse struct {
	DueTodayCount    int64    `json:"dueTodayCount"`
	Items            []SrItem `json:"items"`
	OverdueCount     int64    `json:"overdueCount"`
	TotalActiveCount int64    `json:"totalActiveCount"`
}

type SrItem struct {
	CreatedAt      string       `json:"createdAt"`
	CurrentStep    int64        `json:"currentStep"`
	ID             string       `json:"id"`
	LapseCount     int64        `json:"lapseCount"`
	NextReviewDate string       `json:"nextReviewDate"`
	RefType        SrRefType    `json:"refType"`
	Status         SrItemStatus `json:"status"`
	TopicID        *string      `json:"topicId"`
	UserID         string       `json:"userId"`
	WrongAnswerID  *string      `json:"wrongAnswerId"`
}

type StudySessionCompletedEvent struct {
	EventID    string                         `json:"eventId"`
	OccurredAt string                         `json:"occurredAt"`
	Payload    StudySessionCompletedPayload   `json:"payload"`
	Producer   string                         `json:"producer"`
	TraceID    string                         `json:"traceId"`
	Type       StudySessionCompletedEventType `json:"type"`
	Version    string                         `json:"version"`
}

type StudySessionCompletedPayload struct {
	StudySessionID string  `json:"studySessionId"`
	SubjectID      string  `json:"subjectId"`
	TopicID        *string `json:"topicId"`
	UserID         string  `json:"userId"`
}

type SubmitSrReviewRequest struct {
	Result   SrReviewResult `json:"result"`
	SrItemID string         `json:"srItemId"`
}

type SubmitSrReviewResponse struct {
	NextReviewDate string              `json:"nextReviewDate"`
	SrItemID       string              `json:"srItemId"`
	StatusAfter    SrStatusAfterReview `json:"statusAfter"`
	StepAfter      int64               `json:"stepAfter"`
	StepBefore     int64               `json:"stepBefore"`
}

type SrRefType string

const (
	Konu   SrRefType = "konu"
	Yanlis SrRefType = "yanlis"
)

type SrItemStatus string

const (
	Donduruldu         SrItemStatus = "donduruldu"
	SrItemStatusAktif  SrItemStatus = "aktif"
	SrItemStatusKalici SrItemStatus = "kalici"
)

type StudySessionCompletedEventType string

const (
	StudySessionCompleted StudySessionCompletedEventType = "study.session.completed"
)

type SrReviewResult string

const (
	Hatirladim SrReviewResult = "hatirladim"
	Kismen     SrReviewResult = "kismen"
	Unuttum    SrReviewResult = "unuttum"
)

type SrStatusAfterReview string

const (
	SrStatusAfterReviewAktif  SrStatusAfterReview = "aktif"
	SrStatusAfterReviewKalici SrStatusAfterReview = "kalici"
)
