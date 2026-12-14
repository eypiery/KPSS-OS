package client

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"dev.kpssos.realtimegame/internal/checkpoint"
	"dev.kpssos.realtimegame/internal/journal"
)

func testReserveSuccessBody(sessionID string) ReserveResponse {
	subj := "tarih"
	return ReserveResponse{
		SessionID:  sessionID,
		ExpiresAt:  "2026-11-20T12:30:00.000Z",
		Mode:       checkpoint.GameModeHizliTur,
		Scope:      checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeDers, SubjectSlug: &subj},
		ScopeLabel: "TARIH Turu",
		Items: []checkpoint.ReserveItem{
			{
				ItemID:          "item-1",
				SubjectSlug:     "tarih",
				SubjectLabel:    "Tarih",
				TopicSlug:       "tbmm",
				TopicTitle:      "I. TBMM",
				SectionTitle:    "Yasama",
				Prompt:          "Soru 1",
				Options:         []string{"A", "B", "C", "D"},
				Shape:           checkpoint.AnswerShapeYil,
				TimeLimitMs:     15000,
				Href:            "/notlar/tarih/tbmm",
				ServerAnswerKey: checkpoint.ReserveAnswerKey{CorrectIndex: 1},
			},
		},
	}
}

func TestReserveClientHeadersRetriesAndLostResponse(t *testing.T) {
	ctx := context.Background()
	var calls atomic.Int32
	var seenBodies []string
	var mu sync.Mutex

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != ReserveCommandPath || r.Method != http.MethodPost {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		if r.Header.Get(ServiceCallerHeader) != CallerIDRealtimeGame {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		if r.Header.Get(ServiceAuthHeader) != "secret-cred" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		if r.Header.Get("Authorization") != "Bearer user-jwt-1" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		raw, _ := io.ReadAll(r.Body)
		mu.Lock()
		seenBodies = append(seenBodies, string(raw))
		mu.Unlock()

		n := calls.Add(1)
		if n == 1 {
			// Simulate lost response after server side work by closing connection abruptly (hijack).
			if hj, ok := w.(http.Hijacker); ok {
				conn, _, err := hj.Hijack()
				if err == nil {
					_ = conn.Close()
					return
				}
			}
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		if n == 2 {
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"error":{"code":"INTERNAL_ERROR","message":"transient"}}`))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_ = json.NewEncoder(w).Encode(testReserveSuccessBody("sess-reserved-1"))
	}))
	defer srv.Close()

	rc, err := NewReserveClient(ReserveClientConfig{
		BaseURL:     srv.URL,
		CallerID:    CallerIDRealtimeGame,
		Credential:  "secret-cred",
		MaxAttempts: 4,
		BackoffFn:   func(int) time.Duration { return 0 },
	})
	if err != nil {
		t.Fatalf("NewReserveClient: %v", err)
	}

	subj := "tarih"
	res, err := rc.Reserve(ctx, "user-jwt-1", ReserveRequest{
		ReserveRequestID: "00000000-0000-4000-9000-000000000001",
		Mode:             checkpoint.GameModeHizliTur,
		Scope:            checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeDers, SubjectSlug: &subj},
	})
	if err != nil {
		t.Fatalf("Reserve: %v", err)
	}
	if !res.OK || res.Status != 200 || res.Attempts != 3 || res.Response == nil || res.Response.SessionID != "sess-reserved-1" {
		t.Fatalf("unexpected reserve result: %+v", res)
	}
	if len(res.BodyTextsSent) != 3 {
		t.Fatalf("expected 3 body texts sent, got %d", len(res.BodyTextsSent))
	}
	for i, b := range seenBodies {
		if b != res.BodyText {
			t.Fatalf("attempt %d sent different body: %s vs %s", i, b, res.BodyText)
		}
	}
}

func TestReserveClientStopsOn409Conflict(t *testing.T) {
	ctx := context.Background()
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusConflict)
		_, _ = w.Write([]byte(`{"error":{"code":"CONFLICT","message":"conflict","failure":{"code":"RESERVE_CONFLICT","message":"parameter mismatch"}}}`))
	}))
	defer srv.Close()

	rc, err := NewReserveClient(ReserveClientConfig{
		BaseURL:     srv.URL,
		CallerID:    CallerIDRealtimeGame,
		Credential:  "secret-cred",
		MaxAttempts: 5,
		BackoffFn:   func(int) time.Duration { return 0 },
	})
	if err != nil {
		t.Fatalf("NewReserveClient: %v", err)
	}
	res, err := rc.Reserve(ctx, "jwt", ReserveRequest{
		ReserveRequestID: "00000000-0000-4000-9000-000000000009",
		Mode:             checkpoint.GameModeHizliTur,
		Scope:            checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeKarisik},
	})
	if err != nil {
		t.Fatalf("Reserve: %v", err)
	}
	if res.OK || !res.Terminal || res.Status != 409 || res.Attempts != 1 || calls.Load() != 1 {
		t.Fatalf("expected immediate terminal 409 stop, got %+v calls=%d", res, calls.Load())
	}
	if res.Failure == nil || res.Failure.Code != "RESERVE_CONFLICT" {
		t.Fatalf("expected RESERVE_CONFLICT failure, got %+v", res.Failure)
	}
}

func TestFinalizeClientPendingConfirmationJournalRecoveryAndConflict(t *testing.T) {
	ctx := context.Background()
	journalDir := t.TempDir()

	var calls atomic.Int32
	var seenBodies []string
	var mu sync.Mutex

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get(ServiceCallerHeader) != CallerIDRealtimeGame || r.Header.Get(ServiceAuthHeader) != "cred-1" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		raw, _ := io.ReadAll(r.Body)
		mu.Lock()
		seenBodies = append(seenBodies, string(raw))
		mu.Unlock()

		n := calls.Add(1)
		if n <= 3 {
			w.WriteHeader(http.StatusServiceUnavailable)
			_, _ = w.Write([]byte(`{"error":"unavailable"}`))
			return
		}
		if r.URL.Path == "/v1/internal/game/sessions/sess-conflict/finalize" {
			w.WriteHeader(http.StatusConflict)
			_, _ = w.Write([]byte(`{"error":{"code":"CONFLICT","message":"conflict","failure":{"code":"FINALIZATION_CONFLICT","message":"already finalized","storedVersion":1}}}`))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"sessionId":"sess-pend","finalizationVersion":1,"status":"COMMITTED","evidenceDigest":"abc","result":{"sessionId":"sess-pend","userId":"u1","mode":"hizli-tur","scope":{"mode":"karisik"},"correctCount":1,"wrongCount":0,"accuracy":100,"bestCombo":1,"basePoints":100,"comboPoints":0,"perfectBonus":250,"totalScore":350,"isPerfect":true,"durationMs":1000,"createdAt":"2026-11-20T12:00:00.000Z"}}`))
	}))
	defer srv.Close()

	// Phase 1: open journal with MaxRetryAttempts=10 and FinalizeClient with MaxAttempts=3 -> 3 failures leave pending_confirmation.
	j1, err := journal.Open(journal.Config{Dir: journalDir, MaxRetryAttempts: 10})
	if err != nil {
		t.Fatalf("Open j1: %v", err)
	}
	var states []string
	fc1, err := NewFinalizeClient(FinalizeClientConfig{
		BaseURL:     srv.URL,
		CallerID:    CallerIDRealtimeGame,
		Credential:  "cred-1",
		MaxAttempts: 3,
		BackoffFn:   func(int) time.Duration { return 0 },
		Journal:     j1,
		OnStateChange: func(_ string, state string, _ int) {
			states = append(states, state)
		},
	})
	if err != nil {
		t.Fatalf("NewFinalizeClient fc1: %v", err)
	}

	var sel int64 = 1
	req := FinalizeRequest{
		SessionID:           "sess-pend",
		FinalizationVersion: 1,
		Source:              CallerIDRealtimeGame,
		Evidence: checkpoint.FinalizeEvidence{
			Answers: []checkpoint.FinalizeEvidenceAnswer{
				{ItemID: "item-1", SelectedIndex: &sel, ElapsedMs: 900},
			},
		},
		RequestedAt: "2026-11-20T12:05:00.000Z",
	}

	res1, err := fc1.Finalize(ctx, req)
	if err != nil {
		t.Fatalf("Finalize pass 1: %v", err)
	}
	if res1.OK || res1.Terminal || res1.State != journal.StatusPendingConfirmation || res1.Attempts != 3 {
		t.Fatalf("expected pending_confirmation after 3 attempts, got %+v", res1)
	}
	for _, st := range states {
		if st == journal.StatusConfirmed {
			t.Fatalf("never report confirmed during transient failures: %v", states)
		}
	}
	_ = j1.Close()

	// Phase 2: simulate restart -> reopen journal, RecoverAndFlush succeeds on attempt 4 with identical body.
	j2, err := journal.Open(journal.Config{Dir: journalDir, MaxRetryAttempts: 10})
	if err != nil {
		t.Fatalf("Open j2: %v", err)
	}
	defer j2.Close()

	fc2, err := NewFinalizeClient(FinalizeClientConfig{
		BaseURL:     srv.URL,
		CallerID:    CallerIDRealtimeGame,
		Credential:  "cred-1",
		MaxAttempts: 3,
		BackoffFn:   func(int) time.Duration { return 0 },
		Journal:     j2,
	})
	if err != nil {
		t.Fatalf("NewFinalizeClient fc2: %v", err)
	}
	flushed, err := fc2.RecoverAndFlush(ctx)
	if err != nil {
		t.Fatalf("RecoverAndFlush: %v", err)
	}
	if len(flushed) != 1 || !flushed[0].OK || flushed[0].State != journal.StatusConfirmed || flushed[0].Attempts != 4 {
		t.Fatalf("expected confirmed on attempt 4 after restart, got %+v", flushed)
	}
	if len(j2.Pending()) != 0 {
		t.Fatalf("expected 0 pending after confirmation, got %+v", j2.Pending())
	}
	for i, b := range seenBodies {
		if b != res1.BodyText {
			t.Fatalf("attempt %d sent modified body: %s vs %s", i, b, res1.BodyText)
		}
	}

	// Phase 3: 409 FINALIZATION_CONFLICT stops immediately and parses storedVersion.
	conflictRes, err := fc2.Finalize(ctx, FinalizeRequest{
		SessionID:           "sess-conflict",
		FinalizationVersion: 1,
		Source:              CallerIDRealtimeGame,
		Evidence:            checkpoint.FinalizeEvidence{Answers: []checkpoint.FinalizeEvidenceAnswer{}},
		RequestedAt:         "2026-11-20T12:06:00.000Z",
	})
	if err != nil {
		t.Fatalf("Finalize conflict: %v", err)
	}
	if conflictRes.OK || !conflictRes.Terminal || conflictRes.State != journal.StatusRejected || conflictRes.Status != 409 {
		t.Fatalf("expected terminal rejected 409, got %+v", conflictRes)
	}
	if conflictRes.Failure == nil || conflictRes.Failure.Code != "FINALIZATION_CONFLICT" || conflictRes.Failure.StoredVersion == nil || *conflictRes.Failure.StoredVersion != 1 {
		t.Fatalf("expected storedVersion=1 in FINALIZATION_CONFLICT, got %+v", conflictRes.Failure)
	}
}

func TestFinalizeClientStopsAtJournalCutoffAndMarksUnconfirmed(t *testing.T) {
	ctx := context.Background()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadGateway)
	}))
	defer srv.Close()

	j, err := journal.Open(journal.Config{Dir: t.TempDir(), MaxRetryAttempts: 2})
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer j.Close()

	fc, err := NewFinalizeClient(FinalizeClientConfig{
		BaseURL:     srv.URL,
		CallerID:    CallerIDRealtimeGame,
		Credential:  "cred-1",
		MaxAttempts: 5,
		BackoffFn:   func(int) time.Duration { return 0 },
		Journal:     j,
	})
	if err != nil {
		t.Fatalf("NewFinalizeClient: %v", err)
	}
	res, err := fc.Finalize(ctx, FinalizeRequest{
		SessionID:           "sess-cutoff",
		FinalizationVersion: 1,
		Source:              CallerIDRealtimeGame,
		Evidence:            checkpoint.FinalizeEvidence{Answers: []checkpoint.FinalizeEvidenceAnswer{}},
		RequestedAt:         "2026-11-20T12:07:00.000Z",
	})
	if err != nil {
		t.Fatalf("Finalize: %v", err)
	}
	if res.OK || res.Terminal || res.State != journal.StatusUnconfirmed || res.Attempts != 2 {
		t.Fatalf("expected unconfirmed cutoff at 2 attempts, got %+v", res)
	}
	if len(j.Unconfirmed()) != 1 {
		t.Fatalf("expected 1 unconfirmed journal entry, got %+v", j.Unconfirmed())
	}
}
