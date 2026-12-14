package session

import (
	"encoding/json"

	"dev.kpssos.realtimegame/internal/checkpoint"
	"dev.kpssos.realtimegame/internal/client"
)

// ModelConfig configures the deterministic session state machine (mirrors W12-S ModelConfig).
type ModelConfig struct {
	NodeID              string `json:"nodeId"`
	PerNodeCap          int    `json:"perNodeCap"`
	HandshakeDeadlineMs int64  `json:"handshakeDeadlineMs"`
	GracePeriodMs       int64  `json:"gracePeriodMs"`
	LeaseTtlMs          int64  `json:"leaseTtlMs"`
	MaxAnswers          int    `json:"maxAnswers"`
}

// DefaultModelConfig returns W12-S's canonical default configuration.
func DefaultModelConfig() ModelConfig {
	return ModelConfig{
		NodeID:              "node-1",
		PerNodeCap:          100,
		HandshakeDeadlineMs: 5000,
		GracePeriodMs:       30000,
		LeaseTtlMs:          15000,
		MaxAnswers:          MaxEvidenceAnswers,
	}
}

// TokenVerifyResult mirrors W12-S VerifiedTokenResult.
type TokenVerifyResult struct {
	OK      bool
	Sub     string
	Code    string
	Message string
}

// TokenVerifier verifies a bearer token and extracts its authenticated subject.
type TokenVerifier func(token string, nowMs int64) TokenVerifyResult

// ConnectionPhase tracks connection lifecycle phases.
type ConnectionPhase string

const (
	PhaseAwaitingHandshake ConnectionPhase = "awaiting-handshake"
	PhaseReserving         ConnectionPhase = "reserving"
	PhaseActive            ConnectionPhase = "active"
	PhaseClosed            ConnectionPhase = "closed"
)

// HelloStart matches RealtimeGameHelloStart.
type HelloStart struct {
	Mode  checkpoint.GameMode      `json:"mode"`
	Scope checkpoint.FinalizeScope `json:"scope"`
}

// PendingHello stores an in-flight reserve handshake.
type PendingHello struct {
	UserID           string
	ReserveRequestID string
	Start            HelloStart
}

// ConnectionState tracks a single client WebSocket connection.
type ConnectionState struct {
	ConnectionID string
	OpenedAtMs   int64
	Phase        ConnectionPhase
	SessionID    string
	PendingHello *PendingHello
}

// LiveSession stores §RT22 Class-B active session state.
type LiveSession struct {
	SessionID                string
	UserID                   string
	Mode                     checkpoint.GameMode
	Scope                    checkpoint.FinalizeScope
	ScopeLabel               string
	ResumeToken              string
	ResumeTokenHash          string
	ExpiresAt                string
	ExpiresAtMs              int64
	Items                    []checkpoint.ServerItem
	CurrentIndex             int
	Combo                    int
	Score                    int
	Evidence                 checkpoint.FinalizeEvidence
	AnsweredItemIDs          []string
	Status                   checkpoint.CheckpointStatus
	ConnectionID             *string
	DisconnectedAtMs         *int64
	CurrentQuestionShownAtMs int64
	LastClientSeq            *int64
	FinalizedSent            bool
	FinalizedConfirmed       bool
}

// LeaseRecord models exclusive per-session lease ownership in pure state.
type LeaseRecord struct {
	SessionID    string `json:"sessionId"`
	OwnerNodeID  string `json:"ownerNodeId"`
	AcquiredAtMs int64  `json:"acquiredAtMs"`
	ExpiresAtMs  int64  `json:"expiresAtMs"`
}

// TombstoneRecord models a safe-terminated session tombstone.
type TombstoneRecord struct {
	SessionID      string `json:"sessionId"`
	Reason         string `json:"reason"`
	TombstonedAtMs int64  `json:"tombstonedAtMs"`
}

// ReserveTrackingRecord tracks an in-flight or completed reserve request id.
type ReserveTrackingRecord struct {
	UserID    string
	Mode      checkpoint.GameMode
	Scope     checkpoint.FinalizeScope
	SessionID string
}

// NodeModelState is the immutable-step state snapshot of a node.
type NodeModelState struct {
	NodeID          string
	Config          ModelConfig
	Draining        bool
	NextIDSeq       int64
	Connections     map[string]ConnectionState
	ConnOrder       []string
	Sessions        map[string]LiveSession
	SessionOrder    []string
	Checkpoints     map[string]checkpoint.Checkpoint
	Leases          map[string]LeaseRecord
	Tombstones      map[string]TombstoneRecord
	ReserveRequests map[string]ReserveTrackingRecord
}

// ModelInput represents any event fed into Step.
type ModelInput struct {
	Type             string                  `json:"type"`
	ConnectionID     string                  `json:"connectionId,omitempty"`
	Message          json.RawMessage         `json:"message,omitempty"`
	ReserveRequestID string                  `json:"reserveRequestId,omitempty"`
	SessionID        string                  `json:"sessionId,omitempty"`
	OK               bool                    `json:"ok,omitempty"`
	Retryable        bool                    `json:"retryable,omitempty"`
	Status           string                  `json:"status,omitempty"`
	Code             string                  `json:"code,omitempty"`
	Response         *client.ReserveResponse `json:"response,omitempty"`
	Failure          *client.ReserveFailure  `json:"failure,omitempty"`
}

// ServerMessage is a typed server -> client protocol frame.
type ServerMessage struct {
	Type        string                   `json:"type"`
	SessionID   string                   `json:"sessionId,omitempty"`
	ResumeToken string                   `json:"resumeToken,omitempty"`
	ExpiresAt   string                   `json:"expiresAt,omitempty"`
	ItemCount   int                      `json:"itemCount,omitempty"`
	Index       *int                     `json:"index,omitempty"`
	Item        *checkpoint.QuestionItem `json:"item,omitempty"`
	ItemID      string                   `json:"itemId,omitempty"`
	Verdict     string                   `json:"verdict,omitempty"`
	Points      *int                     `json:"points,omitempty"`
	ComboAfter  *int                     `json:"comboAfter,omitempty"`
	Advisory    *bool                    `json:"advisory,omitempty"`
	State       string                   `json:"state,omitempty"`
	Outcome     string                   `json:"outcome,omitempty"`
	Code        string                   `json:"code,omitempty"`
	Message     string                   `json:"message,omitempty"`
}

// ModelOutput represents a message send or connection close emitted by Step.
type ModelOutput struct {
	ConnectionID string         `json:"connectionId"`
	Kind         string         `json:"kind"` // "message" | "close"
	Message      *ServerMessage `json:"message,omitempty"`
	Reason       string         `json:"reason,omitempty"`
}

// ModelEffect represents an external side effect requested by Step.
type ModelEffect struct {
	Type           string                  `json:"type"`
	ConnectionID   string                  `json:"connectionId,omitempty"`
	UserID         string                  `json:"userId,omitempty"`
	Token          string                  `json:"token,omitempty"`
	Request        *client.ReserveRequest  `json:"request,omitempty"`
	SessionID      string                  `json:"sessionId,omitempty"`
	Body           *client.FinalizeRequest `json:"body,omitempty"`
	Checkpoint     *checkpoint.Checkpoint  `json:"checkpoint,omitempty"`
	Reason         string                  `json:"reason,omitempty"`
	TombstonedAtMs *int64                  `json:"tombstonedAtMs,omitempty"`
	OwnerNodeID    string                  `json:"ownerNodeId,omitempty"`
	ExpiresAtMs    *int64                  `json:"expiresAtMs,omitempty"`
}

// StepResult is the deterministic output of Step.
type StepResult struct {
	State   *NodeModelState
	Outputs []ModelOutput
	Effects []ModelEffect
}
