package protocol

// Wire message size ceiling in UTF-8 bytes (W12-C realtime-game.protocol.v1.max-size.golden.json).
const MaxMessageBytes = 32768

// Message type discriminants (D-W12-7).
const (
	TypeHello          = "hello"
	TypeResume         = "resume"
	TypeAnswer         = "answer"
	TypeLeave          = "leave"
	TypePing           = "ping"
	TypeWelcome        = "welcome"
	TypeQuestion       = "question"
	TypeAnswerResult   = "answer-result"
	TypeFinalizeStatus = "finalize-status"
	TypeTerminated     = "terminated"
	TypeError          = "error"
	TypePong           = "pong"
)

// Schema field bounds.
const (
	TokenMaxLength       = 8192
	ResumeTokenMinLength = 16
	ResumeTokenMaxLength = 512
	ItemIDMaxLength      = 64
	SlugMaxLength        = 128
	SmallIntMin          = -32768
	SmallIntMax          = 32767
	Int32Max             = 2147483647
	MaxItems             = 200
)

// GameCoreGameMode mirrors GameCoreGameMode from game-core.finalize-session.v1.json.
type GameCoreGameMode string

const (
	GameCoreGameModeHizliTur GameCoreGameMode = "hizli-tur"
)

// GameCoreScopeMode mirrors GameCoreScopeMode from game-core.finalize-session.v1.json.
type GameCoreScopeMode string

const (
	GameCoreScopeModeKarisik GameCoreScopeMode = "karisik"
	GameCoreScopeModeDers    GameCoreScopeMode = "ders"
	GameCoreScopeModeKonu    GameCoreScopeMode = "konu"
)

// GameCoreFinalizeScope mirrors GameCoreFinalizeScope. CLOSED.
type GameCoreFinalizeScope struct {
	Mode        GameCoreScopeMode `json:"mode"`                  // required
	SubjectSlug *string           `json:"subjectSlug,omitempty"` // optional
	TopicSlug   *string           `json:"topicSlug,omitempty"`   // optional
}

// GameCoreFinalizeSessionSource mirrors GameCoreFinalizeSessionSource.
type GameCoreFinalizeSessionSource string

const (
	GameCoreFinalizeSessionSourceUserFinish   GameCoreFinalizeSessionSource = "user-finish"
	GameCoreFinalizeSessionSourceRealtimeGame GameCoreFinalizeSessionSource = "realtime-game"
)

// GameCoreFinalizeEvidenceAnswer mirrors GameCoreFinalizeEvidenceAnswer. CLOSED.
type GameCoreFinalizeEvidenceAnswer struct {
	ItemID        string `json:"itemId"`        // required
	SelectedIndex *int64 `json:"selectedIndex"` // required, nullable
	ElapsedMs     int64  `json:"elapsedMs"`     // required
}

// GameCoreFinalizeEvidence mirrors GameCoreFinalizeEvidence. CLOSED.
type GameCoreFinalizeEvidence struct {
	Answers []GameCoreFinalizeEvidenceAnswer `json:"answers"` // required
}

// GameCoreFinalizeSessionRequest mirrors GameCoreFinalizeSessionRequest. CLOSED.
type GameCoreFinalizeSessionRequest struct {
	SessionID           string                        `json:"sessionId"`           // required
	FinalizationVersion int64                         `json:"finalizationVersion"` // required
	Source              GameCoreFinalizeSessionSource `json:"source"`              // required
	Evidence            GameCoreFinalizeEvidence      `json:"evidence"`            // required
	RequestedAt         string                        `json:"requestedAt"`         // required
}

// GameCoreFinalizeSessionStatus mirrors GameCoreFinalizeSessionStatus.
type GameCoreFinalizeSessionStatus string

const (
	GameCoreFinalizeSessionStatusCOMMITTED        GameCoreFinalizeSessionStatus = "COMMITTED"
	GameCoreFinalizeSessionStatusALREADYCOMMITTED GameCoreFinalizeSessionStatus = "ALREADY_COMMITTED"
)

// GameCoreFinalizeResult mirrors GameCoreFinalizeResult. CLOSED.
type GameCoreFinalizeResult struct {
	SessionID    string                `json:"sessionId"`    // required
	UserID       string                `json:"userId"`       // required
	Mode         GameCoreGameMode      `json:"mode"`         // required
	Scope        GameCoreFinalizeScope `json:"scope"`        // required
	CorrectCount int64                 `json:"correctCount"` // required
	WrongCount   int64                 `json:"wrongCount"`   // required
	Accuracy     int64                 `json:"accuracy"`     // required
	BestCombo    int64                 `json:"bestCombo"`    // required
	BasePoints   int64                 `json:"basePoints"`   // required
	ComboPoints  int64                 `json:"comboPoints"`  // required
	PerfectBonus int64                 `json:"perfectBonus"` // required
	TotalScore   int64                 `json:"totalScore"`   // required
	IsPerfect    bool                  `json:"isPerfect"`    // required
	DurationMs   int64                 `json:"durationMs"`   // required
	CreatedAt    string                `json:"createdAt"`    // required
}

// GameCoreFinalizeSessionResponse mirrors GameCoreFinalizeSessionResponse. CLOSED.
type GameCoreFinalizeSessionResponse struct {
	SessionID           string                        `json:"sessionId"`           // required
	FinalizationVersion int64                         `json:"finalizationVersion"` // required
	Status              GameCoreFinalizeSessionStatus `json:"status"`              // required
	EvidenceDigest      string                        `json:"evidenceDigest"`      // required
	Result              GameCoreFinalizeResult        `json:"result"`              // required
}

// GameCoreFinalizeSessionFailureCode mirrors GameCoreFinalizeSessionFailureCode.
type GameCoreFinalizeSessionFailureCode string

const (
	GameCoreFinalizeSessionFailureCodeFINALIZATIONCONFLICT  GameCoreFinalizeSessionFailureCode = "FINALIZATION_CONFLICT"
	GameCoreFinalizeSessionFailureCodeSESSIONNOTFOUND       GameCoreFinalizeSessionFailureCode = "SESSION_NOT_FOUND"
	GameCoreFinalizeSessionFailureCodeSESSIONNOTFINALIZABLE GameCoreFinalizeSessionFailureCode = "SESSION_NOT_FINALIZABLE"
	GameCoreFinalizeSessionFailureCodeEVIDENCEINVALID       GameCoreFinalizeSessionFailureCode = "EVIDENCE_INVALID"
)

// GameCoreFinalizeSessionFailure mirrors GameCoreFinalizeSessionFailure. CLOSED.
type GameCoreFinalizeSessionFailure struct {
	Code          GameCoreFinalizeSessionFailureCode `json:"code"`                    // required
	Message       string                             `json:"message"`                 // required
	StoredVersion *int64                             `json:"storedVersion,omitempty"` // optional, nullable
}

// -----------------------------------------------------------------------------
// W12-C realtimeGame.protocol v1 (realtime-game-protocol.v1.json)
// -----------------------------------------------------------------------------

// RealtimeGameAnswerShape mirrors RealtimeGameAnswerShape.
type RealtimeGameAnswerShape string

const (
	RealtimeGameAnswerShapeYil   RealtimeGameAnswerShape = "yil"
	RealtimeGameAnswerShapeTarih RealtimeGameAnswerShape = "tarih"
	RealtimeGameAnswerShapeSayi  RealtimeGameAnswerShape = "sayi"
	RealtimeGameAnswerShapeMetin RealtimeGameAnswerShape = "metin"
)

// RealtimeGameAnswerVerdict mirrors RealtimeGameAnswerVerdict.
type RealtimeGameAnswerVerdict string

const (
	RealtimeGameAnswerVerdictRight   RealtimeGameAnswerVerdict = "right"
	RealtimeGameAnswerVerdictWrong   RealtimeGameAnswerVerdict = "wrong"
	RealtimeGameAnswerVerdictTimeout RealtimeGameAnswerVerdict = "timeout"
)

// RealtimeGameFinalizeState mirrors RealtimeGameFinalizeState.
type RealtimeGameFinalizeState string

const (
	RealtimeGameFinalizeStatePendingConfirmation RealtimeGameFinalizeState = "pending_confirmation"
	RealtimeGameFinalizeStateConfirmed           RealtimeGameFinalizeState = "confirmed"
	RealtimeGameFinalizeStateRejected            RealtimeGameFinalizeState = "rejected"
)

// RealtimeGameTerminationOutcome mirrors RealtimeGameTerminationOutcome.
type RealtimeGameTerminationOutcome string

const (
	RealtimeGameTerminationOutcomeFinished         RealtimeGameTerminationOutcome = "finished"
	RealtimeGameTerminationOutcomeExpired          RealtimeGameTerminationOutcome = "expired"
	RealtimeGameTerminationOutcomeSafeTerminated   RealtimeGameTerminationOutcome = "safe-terminated"
	RealtimeGameTerminationOutcomeIdentityMismatch RealtimeGameTerminationOutcome = "identity-mismatch"
	RealtimeGameTerminationOutcomeStartRejected    RealtimeGameTerminationOutcome = "start-rejected"
	RealtimeGameTerminationOutcomeOverloaded       RealtimeGameTerminationOutcome = "overloaded"
	RealtimeGameTerminationOutcomeDraining         RealtimeGameTerminationOutcome = "draining"
	RealtimeGameTerminationOutcomeProtocolError    RealtimeGameTerminationOutcome = "protocol-error"
)

// RealtimeGameCheckpointStatus mirrors RealtimeGameCheckpointStatus.
type RealtimeGameCheckpointStatus string

const (
	RealtimeGameCheckpointStatusActive         RealtimeGameCheckpointStatus = "active"
	RealtimeGameCheckpointStatusFinalizing     RealtimeGameCheckpointStatus = "finalizing"
	RealtimeGameCheckpointStatusSafeTerminated RealtimeGameCheckpointStatus = "safe-terminated"
	RealtimeGameCheckpointStatusFinished       RealtimeGameCheckpointStatus = "finished"
	RealtimeGameCheckpointStatusExpired        RealtimeGameCheckpointStatus = "expired"
)

// RealtimeGameHelloStart mirrors RealtimeGameHelloStart. CLOSED.
type RealtimeGameHelloStart struct {
	Mode  GameCoreGameMode      `json:"mode"`  // required
	Scope GameCoreFinalizeScope `json:"scope"` // required
}

// RealtimeGameHelloMessage mirrors RealtimeGameHelloMessage. CLOSED.
type RealtimeGameHelloMessage struct {
	Type  string                 `json:"type"`  // required
	Token string                 `json:"token"` // required
	Start RealtimeGameHelloStart `json:"start"` // required
}

// RealtimeGameResumeMessage mirrors RealtimeGameResumeMessage. CLOSED.
type RealtimeGameResumeMessage struct {
	Type        string `json:"type"`        // required
	Token       string `json:"token"`       // required
	SessionID   string `json:"sessionId"`   // required
	ResumeToken string `json:"resumeToken"` // required
}

// RealtimeGameAnswerMessage mirrors RealtimeGameAnswerMessage. CLOSED.
type RealtimeGameAnswerMessage struct {
	Type        string `json:"type"`        // required
	ItemID      string `json:"itemId"`      // required
	ChoiceIndex *int64 `json:"choiceIndex"` // required, nullable
	ClientSeq   int64  `json:"clientSeq"`   // required
}

// RealtimeGameLeaveMessage mirrors RealtimeGameLeaveMessage. CLOSED.
type RealtimeGameLeaveMessage struct {
	Type string `json:"type"` // required
}

// RealtimeGamePingMessage mirrors RealtimeGamePingMessage. CLOSED.
type RealtimeGamePingMessage struct {
	Type string `json:"type"` // required
}

// RealtimeGameWelcomeMessage mirrors RealtimeGameWelcomeMessage. CLOSED.
type RealtimeGameWelcomeMessage struct {
	Type        string `json:"type"`        // required
	SessionID   string `json:"sessionId"`   // required
	ResumeToken string `json:"resumeToken"` // required
	ExpiresAt   string `json:"expiresAt"`   // required
	ItemCount   int64  `json:"itemCount"`   // required
}

// RealtimeGameQuestionItem mirrors RealtimeGameQuestionItem (no answer key). CLOSED.
type RealtimeGameQuestionItem struct {
	ItemID       string                  `json:"itemId"`               // required
	QuestionID   *string                 `json:"questionId,omitempty"` // optional
	SubjectSlug  string                  `json:"subjectSlug"`          // required
	SubjectLabel string                  `json:"subjectLabel"`         // required
	TopicSlug    string                  `json:"topicSlug"`            // required
	TopicTitle   string                  `json:"topicTitle"`           // required
	SectionTitle string                  `json:"sectionTitle"`         // required
	Prompt       string                  `json:"prompt"`               // required
	Options      []string                `json:"options"`              // required
	Shape        RealtimeGameAnswerShape `json:"shape"`                // required
	TimeLimitMs  int64                   `json:"timeLimitMs"`          // required
	Href         string                  `json:"href"`                 // required
}

// RealtimeGameQuestionMessage mirrors RealtimeGameQuestionMessage. CLOSED.
type RealtimeGameQuestionMessage struct {
	Type  string                   `json:"type"`  // required
	Index int64                    `json:"index"` // required
	Item  RealtimeGameQuestionItem `json:"item"`  // required
}

// RealtimeGameAnswerResultMessage mirrors RealtimeGameAnswerResultMessage. CLOSED.
type RealtimeGameAnswerResultMessage struct {
	Type       string                    `json:"type"`       // required
	ItemID     string                    `json:"itemId"`     // required
	Verdict    RealtimeGameAnswerVerdict `json:"verdict"`    // required
	Points     int64                     `json:"points"`     // required
	ComboAfter int64                     `json:"comboAfter"` // required
	Advisory   bool                      `json:"advisory"`   // required
}

// RealtimeGameFinalizeStatusMessage mirrors RealtimeGameFinalizeStatusMessage. CLOSED.
type RealtimeGameFinalizeStatusMessage struct {
	Type  string                    `json:"type"`  // required
	State RealtimeGameFinalizeState `json:"state"` // required
}

// RealtimeGameTerminatedMessage mirrors RealtimeGameTerminatedMessage. CLOSED.
type RealtimeGameTerminatedMessage struct {
	Type    string                         `json:"type"`    // required
	Outcome RealtimeGameTerminationOutcome `json:"outcome"` // required
}

// RealtimeGameErrorMessage mirrors RealtimeGameErrorMessage. CLOSED.
type RealtimeGameErrorMessage struct {
	Type    string `json:"type"`    // required
	Code    string `json:"code"`    // required
	Message string `json:"message"` // required
}

// RealtimeGamePongMessage mirrors RealtimeGamePongMessage. CLOSED.
type RealtimeGamePongMessage struct {
	Type string `json:"type"` // required
}

// RealtimeGameServerItem mirrors RealtimeGameServerItem (server-only). CLOSED.
type RealtimeGameServerItem struct {
	ItemID       string                  `json:"itemId"`               // required
	QuestionID   *string                 `json:"questionId,omitempty"` // optional
	SubjectSlug  string                  `json:"subjectSlug"`          // required
	SubjectLabel string                  `json:"subjectLabel"`         // required
	TopicSlug    string                  `json:"topicSlug"`            // required
	TopicTitle   string                  `json:"topicTitle"`           // required
	SectionTitle string                  `json:"sectionTitle"`         // required
	Prompt       string                  `json:"prompt"`               // required
	Options      []string                `json:"options"`              // required
	CorrectIndex int64                   `json:"correctIndex"`         // required
	Shape        RealtimeGameAnswerShape `json:"shape"`                // required
	TimeLimitMs  int64                   `json:"timeLimitMs"`          // required
	Href         string                  `json:"href"`                 // required
}

// RealtimeGameCheckpoint mirrors RealtimeGameCheckpoint (server-only). CLOSED.
type RealtimeGameCheckpoint struct {
	SessionID       string                       `json:"sessionId"`       // required
	UserID          string                       `json:"userId"`          // required
	Mode            GameCoreGameMode             `json:"mode"`            // required
	Scope           GameCoreFinalizeScope        `json:"scope"`           // required
	ScopeLabel      string                       `json:"scopeLabel"`      // required
	ResumeTokenHash string                       `json:"resumeTokenHash"` // required
	ExpiresAt       string                       `json:"expiresAt"`       // required
	CheckpointedAt  string                       `json:"checkpointedAt"`  // required
	CurrentIndex    int64                        `json:"currentIndex"`    // required
	Combo           int64                        `json:"combo"`           // required
	Score           int64                        `json:"score"`           // required
	Items           []RealtimeGameServerItem     `json:"items"`           // required
	Evidence        GameCoreFinalizeEvidence     `json:"evidence"`        // required
	Status          RealtimeGameCheckpointStatus `json:"status"`          // required
}

// -----------------------------------------------------------------------------
// W12-C gameCore.reserveRealtimeSession v1 (game-core.reserve-realtime-session.v1.json)
// -----------------------------------------------------------------------------

// GameCoreReserveRealtimeSessionRequest mirrors GameCoreReserveRealtimeSessionRequest. CLOSED.
type GameCoreReserveRealtimeSessionRequest struct {
	ReserveRequestID string                `json:"reserveRequestId"` // required
	Mode             GameCoreGameMode      `json:"mode"`             // required
	Scope            GameCoreFinalizeScope `json:"scope"`            // required
}

// GameCoreReserveRealtimeSessionAnswerKey mirrors GameCoreReserveRealtimeSessionAnswerKey (server-only). CLOSED.
type GameCoreReserveRealtimeSessionAnswerKey struct {
	CorrectIndex int64 `json:"correctIndex"` // required
}

// GameCoreReserveRealtimeSessionItem mirrors GameCoreReserveRealtimeSessionItem (server-only). CLOSED.
type GameCoreReserveRealtimeSessionItem struct {
	ItemID          string                                  `json:"itemId"`               // required
	QuestionID      *string                                 `json:"questionId,omitempty"` // optional
	SubjectSlug     string                                  `json:"subjectSlug"`          // required
	SubjectLabel    string                                  `json:"subjectLabel"`         // required
	TopicSlug       string                                  `json:"topicSlug"`            // required
	TopicTitle      string                                  `json:"topicTitle"`           // required
	SectionTitle    string                                  `json:"sectionTitle"`         // required
	Prompt          string                                  `json:"prompt"`               // required
	Options         []string                                `json:"options"`              // required
	Shape           RealtimeGameAnswerShape                 `json:"shape"`                // required
	TimeLimitMs     int64                                   `json:"timeLimitMs"`          // required
	Href            string                                  `json:"href"`                 // required
	ServerAnswerKey GameCoreReserveRealtimeSessionAnswerKey `json:"serverAnswerKey"`      // required
}

// GameCoreReserveRealtimeSessionResponse mirrors GameCoreReserveRealtimeSessionResponse. CLOSED.
type GameCoreReserveRealtimeSessionResponse struct {
	SessionID  string                               `json:"sessionId"`  // required
	ExpiresAt  string                               `json:"expiresAt"`  // required
	Mode       GameCoreGameMode                     `json:"mode"`       // required
	Scope      GameCoreFinalizeScope                `json:"scope"`      // required
	ScopeLabel string                               `json:"scopeLabel"` // required
	Items      []GameCoreReserveRealtimeSessionItem `json:"items"`      // required
}

// GameCoreReserveRealtimeSessionFailureCode mirrors GameCoreReserveRealtimeSessionFailureCode.
type GameCoreReserveRealtimeSessionFailureCode string

const (
	GameCoreReserveRealtimeSessionFailureCodeRESERVECONFLICT       GameCoreReserveRealtimeSessionFailureCode = "RESERVE_CONFLICT"
	GameCoreReserveRealtimeSessionFailureCodeRESERVEINVALID        GameCoreReserveRealtimeSessionFailureCode = "RESERVE_INVALID"
	GameCoreReserveRealtimeSessionFailureCodeINSUFFICIENTQUESTIONS GameCoreReserveRealtimeSessionFailureCode = "INSUFFICIENT_QUESTIONS"
)

// GameCoreReserveRealtimeSessionFailure mirrors GameCoreReserveRealtimeSessionFailure. CLOSED.
type GameCoreReserveRealtimeSessionFailure struct {
	Code    GameCoreReserveRealtimeSessionFailureCode `json:"code"`    // required
	Message string                                    `json:"message"` // required
}
