package client

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"dev.kpssos.realtimegame/internal/checkpoint"
)

const (
	// ServiceAuthHeader is the Stage-1 workload credential header.
	ServiceAuthHeader = "x-service-auth"
	// ServiceCallerHeader is the Stage-1 workload identity header.
	ServiceCallerHeader = "x-service-caller"
	// CallerIDRealtimeGame is the sole permitted caller identity for services/realtime-game.
	CallerIDRealtimeGame = "realtime-game"

	// ReserveCommandPath is Game Core's idempotent realtime session reserve endpoint.
	ReserveCommandPath = "/v1/internal/game/realtime-sessions"

	defaultMaxAttempts = 5
	defaultTimeout     = 5 * time.Second
)

// ReserveRequest matches gameCore.reserveRealtimeSession v1 request (CLOSED, no userId).
type ReserveRequest struct {
	ReserveRequestID string                   `json:"reserveRequestId"`
	Mode             checkpoint.GameMode      `json:"mode"`
	Scope            checkpoint.FinalizeScope `json:"scope"`
}

// ReserveResponse matches GameCoreReserveRealtimeSessionResponse.
type ReserveResponse struct {
	SessionID  string                   `json:"sessionId"`
	ExpiresAt  string                   `json:"expiresAt"`
	Mode       checkpoint.GameMode      `json:"mode"`
	Scope      checkpoint.FinalizeScope `json:"scope"`
	ScopeLabel string                   `json:"scopeLabel"`
	Items      []checkpoint.ReserveItem `json:"items"`
}

// ReserveFailure matches GameCoreReserveRealtimeSessionFailure.
type ReserveFailure struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// ReserveResult captures the outcome and retry metadata of a Reserve call.
type ReserveResult struct {
	OK            bool
	Terminal      bool
	Status        int
	Response      *ReserveResponse
	Failure       *ReserveFailure
	RawBody       string
	Attempts      int
	BodyText      string
	BodyTextsSent []string
	LastError     string
}

// FinalizeRequest matches gameCore.finalizeSession v1 request.
type FinalizeRequest struct {
	SessionID           string                      `json:"sessionId"`
	FinalizationVersion int64                       `json:"finalizationVersion"`
	Source              string                      `json:"source"`
	Evidence            checkpoint.FinalizeEvidence `json:"evidence"`
	RequestedAt         string                      `json:"requestedAt"`
}

// FinalizeResultSummary matches GameCoreFinalizeResult.
type FinalizeResultSummary struct {
	SessionID    string                   `json:"sessionId"`
	UserID       string                   `json:"userId"`
	Mode         checkpoint.GameMode      `json:"mode"`
	Scope        checkpoint.FinalizeScope `json:"scope"`
	CorrectCount int                      `json:"correctCount"`
	WrongCount   int                      `json:"wrongCount"`
	Accuracy     int                      `json:"accuracy"`
	BestCombo    int                      `json:"bestCombo"`
	BasePoints   int                      `json:"basePoints"`
	ComboPoints  int                      `json:"comboPoints"`
	PerfectBonus int                      `json:"perfectBonus"`
	TotalScore   int                      `json:"totalScore"`
	IsPerfect    bool                     `json:"isPerfect"`
	DurationMs   int64                    `json:"durationMs"`
	CreatedAt    string                   `json:"createdAt"`
}

// FinalizeResponse matches GameCoreFinalizeSessionResponse.
type FinalizeResponse struct {
	SessionID           string                `json:"sessionId"`
	FinalizationVersion int64                 `json:"finalizationVersion"`
	Status              string                `json:"status"`
	EvidenceDigest      string                `json:"evidenceDigest"`
	Result              FinalizeResultSummary `json:"result"`
}

// FinalizeFailure matches GameCoreFinalizeSessionFailure.
type FinalizeFailure struct {
	Code          string `json:"code"`
	Message       string `json:"message"`
	StoredVersion *int64 `json:"storedVersion,omitempty"`
}

// FinalizeResult captures the outcome, confirmation state, and retry metadata of a Finalize call.
type FinalizeResult struct {
	OK            bool
	State         string // "pending_confirmation" | "confirmed" | "rejected" | "unconfirmed"
	Terminal      bool
	Status        int
	Response      *FinalizeResponse
	Failure       *FinalizeFailure
	RawBody       string
	Attempts      int
	BodyText      string
	BodyTextsSent []string
	LastError     string
}

func finalCommandPath(sessionID string) string {
	return "/v1/internal/game/sessions/" + sessionID + "/finalize"
}

func defaultBackoff(attempt int) time.Duration {
	if attempt < 1 {
		attempt = 1
	}
	d := 20 * time.Millisecond * time.Duration(1<<(attempt-1))
	if d > 250*time.Millisecond {
		return 250 * time.Millisecond
	}
	return d
}

func sleepContext(ctx context.Context, d time.Duration) error {
	if d <= 0 {
		return ctx.Err()
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}

func applyServiceAuthHeaders(req *http.Request, credential string) {
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set(ServiceCallerHeader, CallerIDRealtimeGame)
	req.Header.Set(ServiceAuthHeader, credential)
}

func normalizeBaseURL(base string) string {
	return strings.TrimRight(strings.TrimSpace(base), "/")
}

type errorEnvelope struct {
	Error *struct {
		Code    string          `json:"code"`
		Message string          `json:"message"`
		Failure json.RawMessage `json:"failure"`
	} `json:"error"`
}
