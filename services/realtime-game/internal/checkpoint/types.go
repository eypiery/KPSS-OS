package checkpoint

// GameMode matches GameCoreGameMode ("hizli-tur").
type GameMode string

const (
	GameModeHizliTur GameMode = "hizli-tur"
)

// ScopeMode matches GameCoreScopeMode ("karisik" | "ders" | "konu").
type ScopeMode string

const (
	ScopeModeKarisik ScopeMode = "karisik"
	ScopeModeDers    ScopeMode = "ders"
	ScopeModeKonu    ScopeMode = "konu"
)

// FinalizeScope matches GameCoreFinalizeScope.
type FinalizeScope struct {
	Mode        ScopeMode `json:"mode"`
	SubjectSlug *string   `json:"subjectSlug,omitempty"`
	TopicSlug   *string   `json:"topicSlug,omitempty"`
}

// FinalizeEvidenceAnswer matches GameCoreFinalizeEvidenceAnswer.
type FinalizeEvidenceAnswer struct {
	ItemID        string `json:"itemId"`
	SelectedIndex *int64 `json:"selectedIndex"`
	ElapsedMs     int64  `json:"elapsedMs"`
}

// FinalizeEvidence matches GameCoreFinalizeEvidence.
type FinalizeEvidence struct {
	Answers []FinalizeEvidenceAnswer `json:"answers"`
}

// AnswerShape matches RealtimeGameAnswerShape.
type AnswerShape string

const (
	AnswerShapeYil   AnswerShape = "yil"
	AnswerShapeTarih AnswerShape = "tarih"
	AnswerShapeSayi  AnswerShape = "sayi"
	AnswerShapeMetin AnswerShape = "metin"
)

// CheckpointStatus matches RealtimeGameCheckpointStatus.
type CheckpointStatus string

const (
	StatusActive         CheckpointStatus = "active"
	StatusFinalizing     CheckpointStatus = "finalizing"
	StatusSafeTerminated CheckpointStatus = "safe-terminated"
	StatusFinished       CheckpointStatus = "finished"
	StatusExpired        CheckpointStatus = "expired"
)

// ReserveAnswerKey matches GameCoreReserveRealtimeSessionAnswerKey (server-only).
type ReserveAnswerKey struct {
	CorrectIndex int `json:"correctIndex"`
}

// ReserveItem matches GameCoreReserveRealtimeSessionItem (server-only).
type ReserveItem struct {
	ItemID          string           `json:"itemId"`
	QuestionID      *string          `json:"questionId,omitempty"`
	SubjectSlug     string           `json:"subjectSlug"`
	SubjectLabel    string           `json:"subjectLabel"`
	TopicSlug       string           `json:"topicSlug"`
	TopicTitle      string           `json:"topicTitle"`
	SectionTitle    string           `json:"sectionTitle"`
	Prompt          string           `json:"prompt"`
	Options         []string         `json:"options"`
	Shape           AnswerShape      `json:"shape"`
	TimeLimitMs     int              `json:"timeLimitMs"`
	Href            string           `json:"href"`
	ServerAnswerKey ReserveAnswerKey `json:"serverAnswerKey"`
}

// QuestionItem matches RealtimeGameQuestionItem (client-visible, zero answer keys).
type QuestionItem struct {
	ItemID       string      `json:"itemId"`
	QuestionID   *string     `json:"questionId,omitempty"`
	SubjectSlug  string      `json:"subjectSlug"`
	SubjectLabel string      `json:"subjectLabel"`
	TopicSlug    string      `json:"topicSlug"`
	TopicTitle   string      `json:"topicTitle"`
	SectionTitle string      `json:"sectionTitle"`
	Prompt       string      `json:"prompt"`
	Options      []string    `json:"options"`
	Shape        AnswerShape `json:"shape"`
	TimeLimitMs  int         `json:"timeLimitMs"`
	Href         string      `json:"href"`
}

// ServerItem matches RealtimeGameServerItem (server-only inside checkpoint).
type ServerItem struct {
	ItemID       string      `json:"itemId"`
	QuestionID   *string     `json:"questionId,omitempty"`
	SubjectSlug  string      `json:"subjectSlug"`
	SubjectLabel string      `json:"subjectLabel"`
	TopicSlug    string      `json:"topicSlug"`
	TopicTitle   string      `json:"topicTitle"`
	SectionTitle string      `json:"sectionTitle"`
	Prompt       string      `json:"prompt"`
	Options      []string    `json:"options"`
	CorrectIndex int         `json:"correctIndex"`
	Shape        AnswerShape `json:"shape"`
	TimeLimitMs  int         `json:"timeLimitMs"`
	Href         string      `json:"href"`
}

// Checkpoint matches RealtimeGameCheckpoint (§RT22 Class C, server-only).
type Checkpoint struct {
	SessionID       string           `json:"sessionId"`
	UserID          string           `json:"userId"`
	Mode            GameMode         `json:"mode"`
	Scope           FinalizeScope    `json:"scope"`
	ScopeLabel      string           `json:"scopeLabel"`
	ResumeTokenHash string           `json:"resumeTokenHash"`
	ExpiresAt       string           `json:"expiresAt"`
	CheckpointedAt  string           `json:"checkpointedAt"`
	CurrentIndex    int              `json:"currentIndex"`
	Combo           int              `json:"combo"`
	Score           int              `json:"score"`
	Items           []ServerItem     `json:"items"`
	Evidence        FinalizeEvidence `json:"evidence"`
	Status          CheckpointStatus `json:"status"`
}
