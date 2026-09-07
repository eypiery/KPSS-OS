// AUTO-GENERATED — DO NOT EDIT.
//
// Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
// source in contracts/schema/. Re-run `npm run contracts:generate` after any
// schema change; `npm run contracts:check` fails on drift or orphan output.
package contracts

// Canonical cross-runtime domain-event envelope (Wave-1 compatibility shape). The generic `version` accepts any MAJOR.MINOR.PATCH; a concrete event contract pins its envelope MAJOR to its own x-contract.version (see events/*.json).
type EventEnvelope struct {
	EventID    string      `json:"eventId"`    // required
	Type       string      `json:"type"`       // required
	Version    string      `json:"version"`    // required
	OccurredAt string      `json:"occurredAt"` // required
	TraceID    string      `json:"traceId"`    // required
	Producer   string      `json:"producer"`   // required
	Payload    interface{} `json:"payload"`    // required
}

type SrItem struct {
	ID             string       `json:"id"`                      // required
	UserID         string       `json:"userId"`                  // required
	RefType        SrRefType    `json:"refType"`                 // required
	TopicID        *string      `json:"topicId,omitempty"`       // optional, nullable
	WrongAnswerID  *string      `json:"wrongAnswerId,omitempty"` // optional, nullable
	CurrentStep    SrStep       `json:"currentStep"`             // required
	NextReviewDate string       `json:"nextReviewDate"`          // required
	Status         SrItemStatus `json:"status"`                  // required
	LapseCount     int64        `json:"lapseCount"`              // required
	CreatedAt      string       `json:"createdAt"`               // required
}

// Whether the item tracks a topic (konu) or a wrong answer (yanlis).
type SrRefType string

const (
	SrRefTypeKonu   SrRefType = "konu"
	SrRefTypeYanlis SrRefType = "yanlis"
)

// Ladder step in days.
// allowed values: 1, 3, 7, 14, 30
type SrStep int64

var SrStepAllowed = []int64{1, 3, 7, 14, 30}

// aktif = active, kalici = graduated/permanent, donduruldu = frozen.
type SrItemStatus string

const (
	SrItemStatusAktif      SrItemStatus = "aktif"
	SrItemStatusKalici     SrItemStatus = "kalici"
	SrItemStatusDonduruldu SrItemStatus = "donduruldu"
)

// EventEnvelope narrowed to the study.session.completed fact. The envelope MAJOR is pinned to this contract's x-contract.version (1); MINOR/PATCH may still evolve within major 1.
type StudySessionCompletedEvent struct {
	EventID    string                         `json:"eventId"`    // required
	Type       StudySessionCompletedEventType `json:"type"`       // required
	Version    string                         `json:"version"`    // required
	OccurredAt string                         `json:"occurredAt"` // required
	TraceID    string                         `json:"traceId"`    // required
	Producer   string                         `json:"producer"`   // required
	Payload    StudySessionCompletedPayload   `json:"payload"`    // required
}

// Discriminant literal for this event contract.
type StudySessionCompletedEventType string

const (
	StudySessionCompletedEventTypeStudySessionCompleted StudySessionCompletedEventType = "study.session.completed"
)

// Bounded payload: stable identifiers only (§C9.1). Field shape matches the trigger's jsonb_build_object exactly.
type StudySessionCompletedPayload struct {
	StudySessionID string  `json:"studySessionId"` // required
	UserID         string  `json:"userId"`         // required
	SubjectID      string  `json:"subjectId"`      // required
	TopicID        *string `json:"topicId"`        // required, nullable
}

type SubmitSrReviewRequest struct {
	SrItemID string         `json:"srItemId"` // required
	Result   SrReviewResult `json:"result"`   // required
}

type SubmitSrReviewResponse struct {
	SrItemID       string              `json:"srItemId"`       // required
	StepBefore     int64               `json:"stepBefore"`     // required
	StepAfter      SrStep              `json:"stepAfter"`      // required
	StatusAfter    SrStatusAfterReview `json:"statusAfter"`    // required
	NextReviewDate string              `json:"nextReviewDate"` // required
}

// unuttum = forgot, kismen = partial, hatirladim = recalled.
type SrReviewResult string

const (
	SrReviewResultUnuttum    SrReviewResult = "unuttum"
	SrReviewResultKismen     SrReviewResult = "kismen"
	SrReviewResultHatirladim SrReviewResult = "hatirladim"
)

// Item status after applying the review (a review never freezes an item).
type SrStatusAfterReview string

const (
	SrStatusAfterReviewAktif  SrStatusAfterReview = "aktif"
	SrStatusAfterReviewKalici SrStatusAfterReview = "kalici"
)

// Query parameters. `today` defaults to the server's current date when omitted.
type GetDueReviewsSummaryRequest struct {
	Today *string `json:"today,omitempty"` // optional
}

type GetDueReviewsSummaryResponse struct {
	DueTodayCount    int64    `json:"dueTodayCount"`    // required
	OverdueCount     int64    `json:"overdueCount"`     // required
	TotalActiveCount int64    `json:"totalActiveCount"` // required
	Items            []SrItem `json:"items"`            // required
}
