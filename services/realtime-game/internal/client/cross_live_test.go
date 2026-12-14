package client

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"dev.kpssos.realtimegame/internal/checkpoint"
	"dev.kpssos.realtimegame/internal/journal"
)

func crossTestUUID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%s-%s-%s-%s-%s",
		hex.EncodeToString(b[0:4]),
		hex.EncodeToString(b[4:6]),
		hex.EncodeToString(b[6:8]),
		hex.EncodeToString(b[8:10]),
		hex.EncodeToString(b[10:16]),
	)
}

func requireCrossLiveEnv(t *testing.T) (baseURL, credential, userToken string) {
	t.Helper()
	baseURL = os.Getenv("W12_GO_CROSS_GAME_API_URL")
	if baseURL == "" {
		t.Skip("W12_GO_CROSS_GAME_API_URL not set; skipping Go cross-language live game-api test")
	}
	credential = os.Getenv("W12_GO_CROSS_SERVICE_CREDENTIAL")
	userToken = os.Getenv("W12_GO_CROSS_USER_TOKEN")
	if credential == "" || userToken == "" {
		t.Fatalf("W12_GO_CROSS_SERVICE_CREDENTIAL and W12_GO_CROSS_USER_TOKEN must be set")
	}
	return baseURL, credential, userToken
}

func TestCrossLiveGameApi_RetriesConcurrentRebindPendingLostReserve(t *testing.T) {
	baseURL, credential, userToken := requireCrossLiveEnv(t)
	ctx := context.Background()

	rc, err := NewReserveClient(ReserveClientConfig{
		BaseURL:     baseURL,
		CallerID:    CallerIDRealtimeGame,
		Credential:  credential,
		MaxAttempts: 5,
		BackoffFn:   func(int) time.Duration { return 0 },
	})
	if err != nil {
		t.Fatalf("NewReserveClient: %v", err)
	}

	// (1) 50 sequential retries of one finalize body -> 1 COMMITTED + 49 ALREADY_COMMITTED.
	t.Run("H1_50_sequential_retries", func(t *testing.T) {
		res, err := rc.Reserve(ctx, userToken, ReserveRequest{
			ReserveRequestID: crossTestUUID(),
			Mode:             checkpoint.GameModeHizliTur,
			Scope:            checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeKarisik},
		})
		if err != nil || !res.OK {
			t.Fatalf("Reserve H1 failed: %+v err=%v", res, err)
		}
		answers := make([]checkpoint.FinalizeEvidenceAnswer, 0, 3)
		for _, item := range res.Response.Items[:3] {
			sel := int64(item.ServerAnswerKey.CorrectIndex)
			answers = append(answers, checkpoint.FinalizeEvidenceAnswer{
				ItemID:        item.ItemID,
				SelectedIndex: &sel,
				ElapsedMs:     900,
			})
		}
		req := FinalizeRequest{
			SessionID:           res.Response.SessionID,
			FinalizationVersion: 1,
			Source:              CallerIDRealtimeGame,
			Evidence:            checkpoint.FinalizeEvidence{Answers: answers},
			RequestedAt:         "2026-11-20T12:05:00.000Z",
		}
		committed := 0
		already := 0
		var digest string
		for i := 0; i < 50; i++ {
			fc, fcErr := NewFinalizeClient(FinalizeClientConfig{
				BaseURL:    baseURL,
				CallerID:   CallerIDRealtimeGame,
				Credential: credential,
			})
			if fcErr != nil {
				t.Fatalf("NewFinalizeClient iter %d: %v", i, fcErr)
			}
			out, finErr := fc.Finalize(ctx, req)
			if finErr != nil || !out.OK || out.Response == nil {
				t.Fatalf("finalize iter %d failed: %+v err=%v", i, out, finErr)
			}
			if out.Response.Status == "COMMITTED" {
				committed++
			} else if out.Response.Status == "ALREADY_COMMITTED" {
				already++
			}
			if digest == "" {
				digest = out.Response.EvidenceDigest
			} else if out.Response.EvidenceDigest != digest {
				t.Fatalf("evidence digest mismatch across retries: %s vs %s", out.Response.EvidenceDigest, digest)
			}
		}
		if committed != 1 || already != 49 {
			t.Fatalf("expected 1 COMMITTED + 49 ALREADY_COMMITTED, got %d + %d", committed, already)
		}
	})

	// (2) 16 concurrent identical finalizes -> 1 COMMITTED + 15 ALREADY_COMMITTED.
	t.Run("H2_16_concurrent_identical", func(t *testing.T) {
		res, err := rc.Reserve(ctx, userToken, ReserveRequest{
			ReserveRequestID: crossTestUUID(),
			Mode:             checkpoint.GameModeHizliTur,
			Scope:            checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeKarisik},
		})
		if err != nil || !res.OK {
			t.Fatalf("Reserve H2 failed: %+v err=%v", res, err)
		}
		answers := make([]checkpoint.FinalizeEvidenceAnswer, 0, 2)
		for _, item := range res.Response.Items[:2] {
			sel := int64(item.ServerAnswerKey.CorrectIndex)
			answers = append(answers, checkpoint.FinalizeEvidenceAnswer{
				ItemID:        item.ItemID,
				SelectedIndex: &sel,
				ElapsedMs:     1000,
			})
		}
		req := FinalizeRequest{
			SessionID:           res.Response.SessionID,
			FinalizationVersion: 1,
			Source:              CallerIDRealtimeGame,
			Evidence:            checkpoint.FinalizeEvidence{Answers: answers},
			RequestedAt:         "2026-11-20T12:06:00.000Z",
		}
		var wg sync.WaitGroup
		var committed atomic.Int32
		var already atomic.Int32
		var errs atomic.Int32
		gate := make(chan struct{})
		for i := 0; i < 16; i++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				fc, _ := NewFinalizeClient(FinalizeClientConfig{
					BaseURL:    baseURL,
					CallerID:   CallerIDRealtimeGame,
					Credential: credential,
				})
				<-gate
				out, finErr := fc.Finalize(ctx, req)
				if finErr != nil || !out.OK {
					errs.Add(1)
					return
				}
				if out.Response.Status == "COMMITTED" {
					committed.Add(1)
				} else if out.Response.Status == "ALREADY_COMMITTED" {
					already.Add(1)
				}
			}()
		}
		close(gate)
		wg.Wait()
		if errs.Load() != 0 || committed.Load() != 1 || already.Load() != 15 {
			t.Fatalf("expected 1 COMMITTED + 15 ALREADY_COMMITTED, got committed=%d already=%d errs=%d",
				committed.Load(), already.Load(), errs.Load())
		}
	})

	// (3) Two owners after simulated rebind send different evidence -> 1 COMMITTED + 1 409 FINALIZATION_CONFLICT(storedVersion=1).
	t.Run("H3_two_owners_rebind_conflict", func(t *testing.T) {
		res, err := rc.Reserve(ctx, userToken, ReserveRequest{
			ReserveRequestID: crossTestUUID(),
			Mode:             checkpoint.GameModeHizliTur,
			Scope:            checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeKarisik},
		})
		if err != nil || !res.OK {
			t.Fatalf("Reserve H3 failed: %+v err=%v", res, err)
		}
		it0, it1 := res.Response.Items[0], res.Response.Items[1]
		sel0, sel1 := int64(it0.ServerAnswerKey.CorrectIndex), int64(it1.ServerAnswerKey.CorrectIndex)
		reqA := FinalizeRequest{
			SessionID:           res.Response.SessionID,
			FinalizationVersion: 1,
			Source:              CallerIDRealtimeGame,
			Evidence: checkpoint.FinalizeEvidence{
				Answers: []checkpoint.FinalizeEvidenceAnswer{
					{ItemID: it0.ItemID, SelectedIndex: &sel0, ElapsedMs: 700},
				},
			},
			RequestedAt: "2026-11-20T12:10:00.000Z",
		}
		reqB := FinalizeRequest{
			SessionID:           res.Response.SessionID,
			FinalizationVersion: 1,
			Source:              CallerIDRealtimeGame,
			Evidence: checkpoint.FinalizeEvidence{
				Answers: []checkpoint.FinalizeEvidenceAnswer{
					{ItemID: it0.ItemID, SelectedIndex: &sel0, ElapsedMs: 700},
					{ItemID: it1.ItemID, SelectedIndex: &sel1, ElapsedMs: 800},
				},
			},
			RequestedAt: "2026-11-20T12:10:01.000Z",
		}

		results := make(chan FinalizeResult, 2)
		var wg sync.WaitGroup
		gate := make(chan struct{})
		for _, req := range []FinalizeRequest{reqA, reqB} {
			wg.Add(1)
			go func(r FinalizeRequest) {
				defer wg.Done()
				fc, _ := NewFinalizeClient(FinalizeClientConfig{
					BaseURL:    baseURL,
					CallerID:   CallerIDRealtimeGame,
					Credential: credential,
				})
				<-gate
				out, _ := fc.Finalize(ctx, r)
				results <- out
			}(req)
		}
		close(gate)
		wg.Wait()
		close(results)

		var wins, conflicts int
		for r := range results {
			if r.OK && r.Response != nil && r.Response.Status == "COMMITTED" {
				wins++
			} else if !r.OK && r.Terminal && r.Status == 409 && r.Failure != nil &&
				r.Failure.Code == "FINALIZATION_CONFLICT" && r.Failure.StoredVersion != nil && *r.Failure.StoredVersion == 1 {
				conflicts++
			} else {
				t.Fatalf("unexpected H3 result: %+v", r)
			}
		}
		if wins != 1 || conflicts != 1 {
			t.Fatalf("expected 1 win and 1 conflict, got wins=%d conflicts=%d", wins, conflicts)
		}
	})

	// (4) Pending confirmation across K=3 injected failures -> journal retains entry, K+1 commits & confirms.
	t.Run("H4_pending_confirmation_journal", func(t *testing.T) {
		res, err := rc.Reserve(ctx, userToken, ReserveRequest{
			ReserveRequestID: crossTestUUID(),
			Mode:             checkpoint.GameModeHizliTur,
			Scope:            checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeKarisik},
		})
		if err != nil || !res.OK {
			t.Fatalf("Reserve H4 failed: %+v err=%v", res, err)
		}
		dir := t.TempDir()
		j1, err := journal.Open(journal.Config{Dir: dir, MaxRetryAttempts: 10})
		if err != nil {
			t.Fatalf("Open j1: %v", err)
		}
		var calls atomic.Int32
		faultTransport := &http.Client{
			Timeout: 5 * time.Second,
			Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
				if calls.Add(1) <= 3 {
					return nil, errors.New("injected transient transport failure")
				}
				return http.DefaultTransport.RoundTrip(req)
			}),
		}
		fc1, err := NewFinalizeClient(FinalizeClientConfig{
			BaseURL:     baseURL,
			CallerID:    CallerIDRealtimeGame,
			Credential:  credential,
			HTTPClient:  faultTransport,
			MaxAttempts: 3,
			BackoffFn:   func(int) time.Duration { return 0 },
			Journal:     j1,
		})
		if err != nil {
			t.Fatalf("NewFinalizeClient fc1: %v", err)
		}
		sel0 := int64(res.Response.Items[0].ServerAnswerKey.CorrectIndex)
		req := FinalizeRequest{
			SessionID:           res.Response.SessionID,
			FinalizationVersion: 1,
			Source:              CallerIDRealtimeGame,
			Evidence: checkpoint.FinalizeEvidence{
				Answers: []checkpoint.FinalizeEvidenceAnswer{
					{ItemID: res.Response.Items[0].ItemID, SelectedIndex: &sel0, ElapsedMs: 850},
				},
			},
			RequestedAt: "2026-11-20T12:15:00.000Z",
		}
		pass1, err := fc1.Finalize(ctx, req)
		if err != nil || pass1.OK || pass1.State != journal.StatusPendingConfirmation || pass1.Attempts != 3 {
			t.Fatalf("expected pending_confirmation after 3 failures, got %+v err=%v", pass1, err)
		}
		if len(j1.Pending()) != 1 {
			t.Fatalf("expected 1 pending entry, got %+v", j1.Pending())
		}
		_ = j1.Close()

		// Reopen journal on same directory (simulated process restart) and flush attempt 4.
		j2, err := journal.Open(journal.Config{Dir: dir, MaxRetryAttempts: 10})
		if err != nil {
			t.Fatalf("Open j2: %v", err)
		}
		defer j2.Close()
		fc2, err := NewFinalizeClient(FinalizeClientConfig{
			BaseURL:     baseURL,
			CallerID:    CallerIDRealtimeGame,
			Credential:  credential,
			MaxAttempts: 2,
			BackoffFn:   func(int) time.Duration { return 0 },
			Journal:     j2,
		})
		if err != nil {
			t.Fatalf("NewFinalizeClient fc2: %v", err)
		}
		flushed, err := fc2.RecoverAndFlush(ctx)
		if err != nil || len(flushed) != 1 || !flushed[0].OK || flushed[0].Response.Status != "COMMITTED" || flushed[0].Attempts != 4 {
			t.Fatalf("expected attempt 4 COMMITTED after restart, got %+v err=%v", flushed, err)
		}
		if len(j2.Pending()) != 0 {
			t.Fatalf("expected 0 pending after flush, got %+v", j2.Pending())
		}
	})

	// (8) Lost reserve response after server committed 201 -> retry gets 200 with same sessionId.
	t.Run("H8_lost_reserve_response", func(t *testing.T) {
		var dropped atomic.Bool
		dropTransport := &http.Client{
			Timeout: 5 * time.Second,
			Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
				resp, err := http.DefaultTransport.RoundTrip(req)
				if err != nil {
					return nil, err
				}
				if resp.StatusCode == http.StatusCreated && dropped.CompareAndSwap(false, true) {
					_ = resp.Body.Close()
					return nil, errors.New("injected dropped 201 reserve response")
				}
				return resp, nil
			}),
		}
		rcDrop, err := NewReserveClient(ReserveClientConfig{
			BaseURL:     baseURL,
			CallerID:    CallerIDRealtimeGame,
			Credential:  credential,
			HTTPClient:  dropTransport,
			MaxAttempts: 3,
			BackoffFn:   func(int) time.Duration { return 0 },
		})
		if err != nil {
			t.Fatalf("NewReserveClient rcDrop: %v", err)
		}
		reqID := crossTestUUID()
		res, err := rcDrop.Reserve(ctx, userToken, ReserveRequest{
			ReserveRequestID: reqID,
			Mode:             checkpoint.GameModeHizliTur,
			Scope:            checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeKarisik},
		})
		if err != nil || !res.OK || !dropped.Load() || res.Status != 200 || res.Attempts != 2 {
			t.Fatalf("expected 200 replay on attempt 2 after dropped 201, got %+v dropped=%v err=%v", res, dropped.Load(), err)
		}
		if len(res.BodyTextsSent) != 2 || res.BodyTextsSent[0] != res.BodyTextsSent[1] {
			t.Fatalf("expected identical body on retry, got %v", res.BodyTextsSent)
		}
	})
}

// TestCrossLiveGameApi_LateFinalize tests H5 (late finalize when expires_at is in the past -> COMMITTED).
func TestCrossLiveGameApi_LateFinalize(t *testing.T) {
	baseURL, credential, _ := requireCrossLiveEnv(t)
	sessionID := os.Getenv("W12_GO_CROSS_EXPIRED_SESSION_ID")
	itemID := os.Getenv("W12_GO_CROSS_EXPIRED_ITEM_ID")
	if sessionID == "" || itemID == "" {
		t.Skip("W12_GO_CROSS_EXPIRED_SESSION_ID not set; skipping late finalize cross test")
	}
	fc, err := NewFinalizeClient(FinalizeClientConfig{
		BaseURL:    baseURL,
		CallerID:   CallerIDRealtimeGame,
		Credential: credential,
	})
	if err != nil {
		t.Fatalf("NewFinalizeClient: %v", err)
	}
	var sel0 int64 = 0
	out, err := fc.Finalize(context.Background(), FinalizeRequest{
		SessionID:           sessionID,
		FinalizationVersion: 1,
		Source:              CallerIDRealtimeGame,
		Evidence: checkpoint.FinalizeEvidence{
			Answers: []checkpoint.FinalizeEvidenceAnswer{
				{ItemID: itemID, SelectedIndex: &sel0, ElapsedMs: 800},
			},
		},
		RequestedAt: "2026-11-20T14:00:00.000Z",
	})
	if err != nil || !out.OK || out.Response == nil || out.Response.Status != "COMMITTED" {
		t.Fatalf("expected COMMITTED on late finalize, got %+v err=%v", out, err)
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}
