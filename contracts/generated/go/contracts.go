// AUTO-GENERATED — DO NOT EDIT.
//
// Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
// source in contracts/schema/. Re-run `npm run contracts:generate` after any
// schema change; `npm run contracts:check` fails on drift or orphan output.
package contracts

// Tolerant-reader envelope shape. Accepts a legacy (pre-M9.2) 7-field envelope AND an enriched one. The generic `version` accepts any MAJOR.MINOR.PATCH; a concrete event contract pins its envelope MAJOR to its own x-contract.version (see events/*.json). Every M9.2 field is optional here; a new producer emits EnrichedEventEnvelope.
type EventEnvelope struct {
	EventID          string      `json:"eventId"`                    // required
	Type             string      `json:"type"`                       // required
	Version          string      `json:"version"`                    // required
	OccurredAt       string      `json:"occurredAt"`                 // required
	TraceID          string      `json:"traceId"`                    // required
	Producer         string      `json:"producer"`                   // required
	Payload          interface{} `json:"payload"`                    // required
	CorrelationID    *string     `json:"correlationId,omitempty"`    // optional
	CausationID      *string     `json:"causationId,omitempty"`      // optional, nullable
	AggregateType    *string     `json:"aggregateType,omitempty"`    // optional
	AggregateID      *string     `json:"aggregateId,omitempty"`      // optional
	AggregateVersion *int64      `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string     `json:"traceparent,omitempty"`      // optional
	Tracestate       *string     `json:"tracestate,omitempty"`       // optional
}

// The §C9 canonical envelope as emitted by a NEW producer (M9.2 target). Adds the always-present M9.2 lineage + aggregate identity on top of EventEnvelope. `aggregateVersion` stays optional — present only for a genuinely ordered stream (§C10). `causationId` is a required key but may be null (a genuine root).
type EnrichedEventEnvelope struct {
	EventID          string      `json:"eventId"`                    // required
	Type             string      `json:"type"`                       // required
	Version          string      `json:"version"`                    // required
	OccurredAt       string      `json:"occurredAt"`                 // required
	TraceID          string      `json:"traceId"`                    // required
	Producer         string      `json:"producer"`                   // required
	Payload          interface{} `json:"payload"`                    // required
	CorrelationID    string      `json:"correlationId"`              // required
	CausationID      *string     `json:"causationId"`                // required, nullable
	AggregateType    string      `json:"aggregateType"`              // required
	AggregateID      string      `json:"aggregateId"`                // required
	AggregateVersion *int64      `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string     `json:"traceparent,omitempty"`      // optional
	Tracestate       *string     `json:"tracestate,omitempty"`       // optional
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

// The current application-level standing of one account, keyed by the Supabase Auth `sub`. The minimum semantically-complete standing fact: who the account is and whether it is allowed to operate. Carries no credentials, no profile data, no Knowledge Engine role (`profiles.ke_role` stays outside this context — §FTA6 / §M12.1), and no email.
type AccountStanding struct {
	UserID   string               `json:"userId"`   // required
	Standing AccountStandingState `json:"standing"` // required
}

// The canonical account-standing state machine values (PLATFORM_ARCHITECTURE §FTA6, MIGRATION_ROADMAP §M12.1). These are exact wire literals and MUST NOT be renamed or extended in v1: `active` = the account operates normally; `suspended` = a platform-global suspension (an admin action; §M12.3); `pending_deletion` = a `RequestAccountDeletion` has been accepted and the deletion tombstone is set (§M12.1 / §M40.1) — the owner-by-owner deletion workflow (§FTA35 / §M40) runs separately and is NOT part of W2-A; `terminated` = the deletion workflow has finalized / tombstoned the account (§FTA35). The concrete transition rules, cancellation semantics, and who may terminate directly are Account Lifecycle domain rules that W2-A does NOT lock (§M12.4).
type AccountStandingState string

const (
	AccountStandingStateActive          AccountStandingState = "active"
	AccountStandingStateSuspended       AccountStandingState = "suspended"
	AccountStandingStatePendingDeletion AccountStandingState = "pending_deletion"
	AccountStandingStateTerminated      AccountStandingState = "terminated"
)

// EventEnvelope narrowed to the study.session.completed fact. The envelope MAJOR is pinned to this contract's x-contract.version (1); MINOR/PATCH may still evolve within major 1.
type StudySessionCompletedEvent struct {
	EventID          string                         `json:"eventId"`                    // required
	Type             StudySessionCompletedEventType `json:"type"`                       // required
	Version          string                         `json:"version"`                    // required
	OccurredAt       string                         `json:"occurredAt"`                 // required
	TraceID          string                         `json:"traceId"`                    // required
	Producer         string                         `json:"producer"`                   // required
	Payload          StudySessionCompletedPayload   `json:"payload"`                    // required
	CorrelationID    *string                        `json:"correlationId,omitempty"`    // optional
	CausationID      *string                        `json:"causationId,omitempty"`      // optional, nullable
	AggregateType    *string                        `json:"aggregateType,omitempty"`    // optional
	AggregateID      *string                        `json:"aggregateId,omitempty"`      // optional
	AggregateVersion *int64                         `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string                        `json:"traceparent,omitempty"`      // optional
	Tracestate       *string                        `json:"tracestate,omitempty"`       // optional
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

// The strict enriched-producer shape for `study.session.completed` v2. Structurally composed over the tolerant `EventEnvelope` base (the neutral IR flattens a single-level `allOf` over a flat object; it does not recurse into `EnrichedEventEnvelope`'s own `allOf`), then every strict new-producer guarantee is restated here directly — exactly the subset `EnrichedEventEnvelope` promotes to `required`: a strict `LineageId` `correlationId`, an explicit `causationId` key (nullable at a genuine root), and `aggregateType` + `aggregateId`. `aggregateVersion` stays optional (no ordered stream). The envelope MAJOR is pinned to this contract's x-contract.version (2).
type StudySessionCompletedV2Event struct {
	EventID          string                           `json:"eventId"`                    // required
	Type             StudySessionCompletedV2EventType `json:"type"`                       // required
	Version          string                           `json:"version"`                    // required
	OccurredAt       string                           `json:"occurredAt"`                 // required
	TraceID          string                           `json:"traceId"`                    // required
	Producer         string                           `json:"producer"`                   // required
	Payload          StudySessionCompletedV2Payload   `json:"payload"`                    // required
	CorrelationID    string                           `json:"correlationId"`              // required
	CausationID      *string                          `json:"causationId"`                // required, nullable
	AggregateType    string                           `json:"aggregateType"`              // required
	AggregateID      string                           `json:"aggregateId"`                // required
	AggregateVersion *int64                           `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string                          `json:"traceparent,omitempty"`      // optional
	Tracestate       *string                          `json:"tracestate,omitempty"`       // optional
}

// Discriminant literal for this event contract. The semantic event TYPE does not change across payload MAJOR versions (§C12.1) — it is exactly `study.session.completed`, identical to v1.
type StudySessionCompletedV2EventType string

const (
	StudySessionCompletedV2EventTypeStudySessionCompleted StudySessionCompletedV2EventType = "study.session.completed"
)

// Bounded payload: stable identifiers only (§C9.1). Field NAMES are unchanged from v1 (`subjectId` / `topicId`, matching the live Progress HTTP/service contract); the VALUE domain is the breaking change — `subjectId` / `topicId` are canonical `@kpss/curriculum` string keys, and `topicId` is REQUIRED non-null.
type StudySessionCompletedV2Payload struct {
	StudySessionID string `json:"studySessionId"` // required
	UserID         string `json:"userId"`         // required
	SubjectID      string `json:"subjectId"`      // required
	TopicID        string `json:"topicId"`        // required
}

// EventEnvelope narrowed to the `account.registered` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit. `aggregateVersion` stays optional. The envelope MAJOR is pinned to this contract's x-contract.version (1).
type AccountRegisteredEvent struct {
	EventID          string                     `json:"eventId"`                    // required
	Type             AccountRegisteredEventType `json:"type"`                       // required
	Version          string                     `json:"version"`                    // required
	OccurredAt       string                     `json:"occurredAt"`                 // required
	TraceID          string                     `json:"traceId"`                    // required
	Producer         string                     `json:"producer"`                   // required
	Payload          AccountRegisteredPayload   `json:"payload"`                    // required
	CorrelationID    string                     `json:"correlationId"`              // required
	CausationID      *string                    `json:"causationId"`                // required, nullable
	AggregateType    string                     `json:"aggregateType"`              // required
	AggregateID      string                     `json:"aggregateId"`                // required
	AggregateVersion *int64                     `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string                    `json:"traceparent,omitempty"`      // optional
	Tracestate       *string                    `json:"tracestate,omitempty"`       // optional
}

// Discriminant literal for this event contract (MIGRATION_ROADMAP §M12.2 exact wire name).
type AccountRegisteredEventType string

const (
	AccountRegisteredEventTypeAccountRegistered AccountRegisteredEventType = "account.registered"
)

// Bounded payload: stable identifiers only (§C9.1). The registration time is the envelope `occurredAt`.
type AccountRegisteredPayload struct {
	UserID string `json:"userId"` // required
}

// EventEnvelope narrowed to the `account.status.changed` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion`. Account standing is a genuinely ordered per-account stream (§C10 / §FTA41), so `aggregateVersion` is the authoritative ordering signal — a downstream security projection uses it for ordering, idempotency (already-applied version → no-op), and stale-event rejection (a lower `aggregateVersion` after a higher one is dropped). This is the §FTA41 'status version'; it reuses the canonical envelope `aggregateVersion` / `stream_sequence` primitive, not a new field. The envelope MAJOR is pinned to this contract's x-contract.version (1).
type AccountStatusChangedEvent struct {
	EventID          string                        `json:"eventId"`               // required
	Type             AccountStatusChangedEventType `json:"type"`                  // required
	Version          string                        `json:"version"`               // required
	OccurredAt       string                        `json:"occurredAt"`            // required
	TraceID          string                        `json:"traceId"`               // required
	Producer         string                        `json:"producer"`              // required
	Payload          AccountStatusChangedPayload   `json:"payload"`               // required
	CorrelationID    string                        `json:"correlationId"`         // required
	CausationID      *string                       `json:"causationId"`           // required, nullable
	AggregateType    string                        `json:"aggregateType"`         // required
	AggregateID      string                        `json:"aggregateId"`           // required
	AggregateVersion int64                         `json:"aggregateVersion"`      // required
	Traceparent      *string                       `json:"traceparent,omitempty"` // optional
	Tracestate       *string                       `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract (PLATFORM_ARCHITECTURE §FTA6 / MIGRATION_ROADMAP §M12.1 exact wire name).
type AccountStatusChangedEventType string

const (
	AccountStatusChangedEventTypeAccountStatusChanged AccountStatusChangedEventType = "account.status.changed"
)

// Bounded payload (§C9.1): sufficient for a downstream local account-standing security projection to update WITHOUT a synchronous Account Lifecycle lookup (§FTA6). Carries only canonical standing semantics. `standing` is the account's state AFTER this transition (a projection sets its local state to exactly this value); `change` is the canonical §FTA6 discriminator for which transition occurred. `change` and `standing` are not cross-validated by this contract — the concrete transition matrix is an Account Lifecycle domain rule W2-A does not lock (§M12.4).
type AccountStatusChangedPayload struct {
	UserID   string               `json:"userId"`   // required
	Standing AccountStandingState `json:"standing"` // required
	Change   AccountStatusChange  `json:"change"`   // required
}

// The exact §FTA6 discriminator set for `account.status.changed` — the kinds of standing transition a security projection distinguishes. Exact wire literals; MUST NOT be renamed or extended in v1. `deletion_requested` here is the projection-facing discriminator for the transition into `pending_deletion`; the dedicated `account.deletion_requested` event (which also triggers the §M40 deletion workflow and is the migration deletion tombstone) is a separate contract.
type AccountStatusChange string

const (
	AccountStatusChangeSuspended         AccountStatusChange = "suspended"
	AccountStatusChangeReactivated       AccountStatusChange = "reactivated"
	AccountStatusChangeDeletionRequested AccountStatusChange = "deletion_requested"
	AccountStatusChangeTerminated        AccountStatusChange = "terminated"
)

// EventEnvelope narrowed to the `account.deletion_requested` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit. `aggregateVersion` stays optional. The envelope MAJOR is pinned to this contract's x-contract.version (1). This event carries no completion, purge, or identity-deletion field by design — it cannot masquerade as a finished deletion.
type AccountDeletionRequestedEvent struct {
	EventID          string                            `json:"eventId"`                    // required
	Type             AccountDeletionRequestedEventType `json:"type"`                       // required
	Version          string                            `json:"version"`                    // required
	OccurredAt       string                            `json:"occurredAt"`                 // required
	TraceID          string                            `json:"traceId"`                    // required
	Producer         string                            `json:"producer"`                   // required
	Payload          AccountDeletionRequestedPayload   `json:"payload"`                    // required
	CorrelationID    string                            `json:"correlationId"`              // required
	CausationID      *string                           `json:"causationId"`                // required, nullable
	AggregateType    string                            `json:"aggregateType"`              // required
	AggregateID      string                            `json:"aggregateId"`                // required
	AggregateVersion *int64                            `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string                           `json:"traceparent,omitempty"`      // optional
	Tracestate       *string                           `json:"tracestate,omitempty"`       // optional
}

// Discriminant literal for this event contract (MIGRATION_ROADMAP §M40.1 / PLATFORM_ARCHITECTURE §FTA35 exact wire name). It is `account.deletion_requested` — a REQUEST — never `account.deletion_completed` / `account.deleted` / `account.terminated`.
type AccountDeletionRequestedEventType string

const (
	AccountDeletionRequestedEventTypeAccountDeletionRequested AccountDeletionRequestedEventType = "account.deletion_requested"
)

// Bounded payload: stable identifiers only (§C9.1). The request-acceptance time is the envelope `occurredAt`. Deliberately minimal: no field asserts that data was deleted, that the identity was removed, or that the workflow completed — the account is in `pending_deletion`, and only that.
type AccountDeletionRequestedPayload struct {
	UserID string `json:"userId"` // required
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

// The command result: the account's `standing` after the request is accepted (expected to be `pending_deletion`), echoed for read-your-writes (§R6). Accepting the request does NOT mean any data was deleted or that the deletion workflow finished.
type RequestAccountDeletionResponse struct {
	UserID   string               `json:"userId"`   // required
	Standing AccountStandingState `json:"standing"` // required
}

// The account to suspend. Carries no credential, no admin-role string, and no Supabase-specific storage detail — only the target identity.
type SuspendAccountRequest struct {
	UserID string `json:"userId"` // required
}

// The command result: the target account's `standing` after suspension (expected to be `suspended`), echoed for read-your-writes (§R6).
type SuspendAccountResponse struct {
	UserID   string               `json:"userId"`   // required
	Standing AccountStandingState `json:"standing"` // required
}

// The account to reactivate. Carries no credential, no admin-role string, and no Supabase-specific storage detail — only the target identity.
type ReactivateAccountRequest struct {
	UserID string `json:"userId"` // required
}

// The command result: the target account's `standing` after reactivation (expected to be `active`), echoed for read-your-writes (§R6).
type ReactivateAccountResponse struct {
	UserID   string               `json:"userId"`   // required
	Standing AccountStandingState `json:"standing"` // required
}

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
