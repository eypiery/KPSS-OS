package session

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"
	"sync/atomic"
	"testing"

	"dev.kpssos.realtimegame/internal/auth"
	"dev.kpssos.realtimegame/internal/checkpoint"
	"dev.kpssos.realtimegame/internal/client"
	"dev.kpssos.realtimegame/internal/drain"
	"dev.kpssos.realtimegame/internal/journal"
	"dev.kpssos.realtimegame/internal/lease"
	"dev.kpssos.realtimegame/internal/protocol"
	"dev.kpssos.realtimegame/internal/telemetry"
)

func TestScoringComboCapAndPerfectRunParity(t *testing.T) {
	items := make([]checkpoint.ServerItem, 10)
	answers := make([]checkpoint.FinalizeEvidenceAnswer, 10)
	for i := 0; i < 10; i++ {
		id := fmt.Sprintf("item-%d", i+1)
		items[i] = checkpoint.ServerItem{
			ItemID:       id,
			SubjectSlug:  "tarih",
			SubjectLabel: "Tarih",
			TopicSlug:    "tbmm",
			TopicTitle:   "TBMM",
			SectionTitle: "S1",
			Prompt:       "P",
			Options:      []string{"A", "B"},
			CorrectIndex: 1,
			Shape:        checkpoint.AnswerShapeMetin,
			TimeLimitMs:  10000,
			Href:         "/notlar/tarih/tbmm",
		}
		var sel int64 = 1
		answers[i] = checkpoint.FinalizeEvidenceAnswer{ItemID: id, SelectedIndex: &sel, ElapsedMs: 500}
	}

	// Combo progression for 10 consecutive right answers:
	// combo 1: 100+0=100, 2: 125, 3: 150, 4: 175, 5: 200, 6: 225, 7: 250, 8: 275, 9: 300, 10: 300 (capped at 200 bonus)
	// basePoints = 1000, comboPoints = 0+25+50+75+100+125+150+175+200+200 = 1100, perfectBonus = 250, total = 2350
	summary, err := SummarizeEvidence(items, checkpoint.FinalizeEvidence{Answers: answers})
	if err != nil {
		t.Fatalf("SummarizeEvidence: %v", err)
	}
	if summary.BasePoints != 1000 || summary.ComboPoints != 1100 || summary.PerfectBonus != 250 || summary.TotalScore != 2350 || !summary.IsPerfect || summary.BestCombo != 10 {
		t.Fatalf("unexpected summary: %+v", summary)
	}
}

func TestEvidenceLimit200AndOrderPreserved(t *testing.T) {
	ev := checkpoint.FinalizeEvidence{Answers: []checkpoint.FinalizeEvidenceAnswer{}}
	for i := 0; i < 200; i++ {
		var sel int64 = 0
		next, code, _, ok := AppendEvidenceAnswer(ev, checkpoint.FinalizeEvidenceAnswer{
			ItemID:        fmt.Sprintf("item-%03d", i),
			SelectedIndex: &sel,
			ElapsedMs:     100,
		}, MaxEvidenceAnswers)
		if !ok || code != "" {
			t.Fatalf("unexpected failure at %d: code=%s", i, code)
		}
		ev = next
	}
	var sel int64 = 0
	_, code, _, ok := AppendEvidenceAnswer(ev, checkpoint.FinalizeEvidenceAnswer{
		ItemID:        "item-201",
		SelectedIndex: &sel,
		ElapsedMs:     100,
	}, MaxEvidenceAnswers)
	if ok || code != "EVIDENCE_LIMIT_EXCEEDED" {
		t.Fatalf("expected EVIDENCE_LIMIT_EXCEEDED at 201, got ok=%v code=%s", ok, code)
	}
}

type fakeReservePort struct {
	fn func(ctx context.Context, token string, req client.ReserveRequest) (client.ReserveResult, error)
}

func (f fakeReservePort) Reserve(ctx context.Context, token string, req client.ReserveRequest) (client.ReserveResult, error) {
	return f.fn(ctx, token, req)
}

type fakeFinalizePort struct {
	fn func(ctx context.Context, req client.FinalizeRequest) (client.FinalizeResult, error)
}

func (f fakeFinalizePort) Finalize(ctx context.Context, req client.FinalizeRequest) (client.FinalizeResult, error) {
	return f.fn(ctx, req)
}

func TestManagerCrashRecoveryRebindAndGraceSafeTermination(t *testing.T) {
	ctx := context.Background()
	cpDir := t.TempDir()
	leaseDir := t.TempDir()
	journalDir := t.TempDir()

	var now atomic.Int64
	now.Store(1_795_176_000_000)

	cpStore1, err := checkpoint.NewFileStore(cpDir)
	if err != nil {
		t.Fatalf("NewFileStore: %v", err)
	}
	leaseStore1, err := lease.NewFileStore(lease.FileStoreConfig{Dir: leaseDir})
	if err != nil {
		t.Fatalf("NewFileStore lease1: %v", err)
	}
	j1, err := journal.Open(journal.Config{Dir: journalDir})
	if err != nil {
		t.Fatalf("Open j1: %v", err)
	}
	defer j1.Close()

	var finalizedCalls atomic.Int32
	mgr1, err := NewManager(ctx, ManagerConfig{
		Model: ModelConfig{
			NodeID:              "node-1",
			PerNodeCap:          10,
			HandshakeDeadlineMs: 5000,
			GracePeriodMs:       30000,
			LeaseTtlMs:          5000,
			MaxAnswers:          200,
		},
		Checkpoints: cpStore1,
		Leases:      leaseStore1,
		Journal:     j1,
		NowMsFn:     now.Load,
		Reserve: fakeReservePort{fn: func(_ context.Context, _ string, _ client.ReserveRequest) (client.ReserveResult, error) {
			return client.ReserveResult{
				OK:     true,
				Status: 201,
				Response: &client.ReserveResponse{
					SessionID:  "00000000-0000-4000-8000-0000000c9901",
					ExpiresAt:  checkpoint.FormatISOMilli(now.Load() + 600_000),
					Mode:       checkpoint.GameModeHizliTur,
					Scope:      checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeKarisik},
					ScopeLabel: "Karışık",
					Items: []checkpoint.ReserveItem{
						{
							ItemID:          "it-1",
							SubjectSlug:     "tarih",
							SubjectLabel:    "Tarih",
							TopicSlug:       "tbmm",
							TopicTitle:      "TBMM",
							SectionTitle:    "S1",
							Prompt:          "P1",
							Options:         []string{"A", "B"},
							Shape:           checkpoint.AnswerShapeMetin,
							TimeLimitMs:     10000,
							Href:            "/notlar/tarih/tbmm",
							ServerAnswerKey: checkpoint.ReserveAnswerKey{CorrectIndex: 1},
						},
						{
							ItemID:          "it-2",
							SubjectSlug:     "tarih",
							SubjectLabel:    "Tarih",
							TopicSlug:       "tbmm",
							TopicTitle:      "TBMM",
							SectionTitle:    "S1",
							Prompt:          "P2",
							Options:         []string{"A", "B"},
							Shape:           checkpoint.AnswerShapeMetin,
							TimeLimitMs:     10000,
							Href:            "/notlar/tarih/tbmm",
							ServerAnswerKey: checkpoint.ReserveAnswerKey{CorrectIndex: 0},
						},
					},
				},
			}, nil
		}},
		Finalize: fakeFinalizePort{fn: func(_ context.Context, req client.FinalizeRequest) (client.FinalizeResult, error) {
			finalizedCalls.Add(1)
			return client.FinalizeResult{
				OK:     true,
				State:  journal.StatusConfirmed,
				Status: 200,
				Response: &client.FinalizeResponse{
					SessionID:           req.SessionID,
					FinalizationVersion: 1,
					Status:              "COMMITTED",
				},
			}, nil
		}},
	})
	if err != nil {
		t.Fatalf("NewManager 1: %v", err)
	}

	mgr1.Connect("c1")
	helloBytes, _ := json.Marshal(map[string]any{
		"type":  "hello",
		"token": "valid:user-1",
		"start": map[string]any{"mode": "hizli-tur", "scope": map[string]any{"mode": "karisik"}},
	})
	outs, err := mgr1.HandleClientMessage(ctx, "c1", helloBytes)
	if err != nil {
		t.Fatalf("Handle hello: %v", err)
	}
	var resumeTok string
	for _, o := range outs {
		if o.Kind == "message" && o.Message != nil && o.Message.Type == "welcome" {
			resumeTok = o.Message.ResumeToken
		}
	}
	if resumeTok == "" {
		t.Fatalf("expected welcome with resumeToken, got %+v", outs)
	}

	// Answer question 1 on node-1, then simulate node-1 crash (no clean disconnect).
	now.Add(1000)
	ans1, _ := json.Marshal(map[string]any{"type": "answer", "itemId": "it-1", "choiceIndex": 1, "clientSeq": 1})
	if _, err := mgr1.HandleClientMessage(ctx, "c1", ans1); err != nil {
		t.Fatalf("Handle answer 1: %v", err)
	}

	// Node-2 boots on same checkpoint/lease/journal dirs after node-1's lease TTL (5000ms) expired, within grace (30000ms).
	now.Add(6000)
	cpStore2, _ := checkpoint.NewFileStore(cpDir)
	leaseStore2, _ := lease.NewFileStore(lease.FileStoreConfig{Dir: leaseDir})
	j2, _ := journal.Open(journal.Config{Dir: journalDir})
	defer j2.Close()

	mgr2, err := NewManager(ctx, ManagerConfig{
		Model: ModelConfig{
			NodeID:              "node-2",
			PerNodeCap:          10,
			HandshakeDeadlineMs: 5000,
			GracePeriodMs:       30000,
			LeaseTtlMs:          15000,
			MaxAnswers:          200,
		},
		Checkpoints: cpStore2,
		Leases:      leaseStore2,
		Journal:     j2,
		NowMsFn:     now.Load,
		Finalize: fakeFinalizePort{fn: func(_ context.Context, req client.FinalizeRequest) (client.FinalizeResult, error) {
			finalizedCalls.Add(1)
			return client.FinalizeResult{
				OK:     true,
				State:  journal.StatusConfirmed,
				Status: 200,
				Response: &client.FinalizeResponse{
					SessionID:           req.SessionID,
					FinalizationVersion: 1,
					Status:              "COMMITTED",
				},
			}, nil
		}},
	})
	if err != nil {
		t.Fatalf("NewManager 2: %v", err)
	}

	mgr2.Connect("c2")
	resumeBytes, _ := json.Marshal(map[string]any{
		"type":        "resume",
		"token":       "valid:user-1",
		"sessionId":   "00000000-0000-4000-8000-0000000c9901",
		"resumeToken": resumeTok,
	})
	resOuts, err := mgr2.HandleClientMessage(ctx, "c2", resumeBytes)
	if err != nil {
		t.Fatalf("Handle resume: %v", err)
	}
	var gotQ1 bool
	for _, o := range resOuts {
		if o.Kind == "message" && o.Message != nil && o.Message.Type == "question" && o.Message.Index != nil && *o.Message.Index == 1 {
			gotQ1 = true
		}
	}
	if !gotQ1 {
		t.Fatalf("expected rebound question index 1, got %+v", resOuts)
	}

	// Answer question 2 on node-2 -> finalizes once.
	now.Add(1000)
	ans2, _ := json.Marshal(map[string]any{"type": "answer", "itemId": "it-2", "choiceIndex": 0, "clientSeq": 2})
	finOuts, err := mgr2.HandleClientMessage(ctx, "c2", ans2)
	if err != nil {
		t.Fatalf("Handle answer 2: %v", err)
	}
	if finalizedCalls.Load() != 1 {
		t.Fatalf("expected exactly 1 finalize call, got %d", finalizedCalls.Load())
	}
	var sawFinished bool
	for _, o := range finOuts {
		if o.Kind == "message" && o.Message != nil && o.Message.Type == "terminated" && o.Message.Outcome == "finished" {
			sawFinished = true
		}
	}
	if !sawFinished {
		t.Fatalf("expected terminated{finished}, got %+v", finOuts)
	}

	// Past grace on unknown/lost session -> safe-terminated + tombstone, zero finalize calls.
	beforeFinalizes := finalizedCalls.Load()
	mgr2.Connect("c3")
	lostResume, _ := json.Marshal(map[string]any{
		"type":        "resume",
		"token":       "valid:user-1",
		"sessionId":   "00000000-0000-4000-8000-0000000c9999",
		"resumeToken": "rtok_missing_00000000000000000000",
	})
	lostOuts, err := mgr2.HandleClientMessage(ctx, "c3", lostResume)
	if err != nil {
		t.Fatalf("Handle lost resume: %v", err)
	}
	if finalizedCalls.Load() != beforeFinalizes {
		t.Fatalf("expected zero finalize calls on safe-terminate")
	}
	if _, hasTb := j2.HasTombstone("00000000-0000-4000-8000-0000000c9999"); !hasTb {
		t.Fatalf("expected durable tombstone in journal")
	}
	var sawSafeTerm bool
	for _, o := range lostOuts {
		if o.Kind == "message" && o.Message != nil && o.Message.Type == "terminated" && o.Message.Outcome == "safe-terminated" {
			sawSafeTerm = true
		}
	}
	if !sawSafeTerm {
		t.Fatalf("expected terminated{safe-terminated}, got %+v", lostOuts)
	}
}

type fakeOutboundSink struct {
	mu     sync.Mutex
	sent   []any
	closed string
}

func (s *fakeOutboundSink) Send(msg any) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sent = append(s.sent, msg)
	return nil
}

func (s *fakeOutboundSink) Close(reason string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.closed = reason
	return nil
}

func TestTransportAdapterImplementsSessionPort(t *testing.T) {
	ctx := context.Background()
	ctrl := drain.NewController(nil)
	adapter, err := NewTransportAdapter(ctx, ManagerConfig{
		Model: DefaultModelConfig(),
		Reserve: fakeReservePort{fn: func(_ context.Context, _ string, _ client.ReserveRequest) (client.ReserveResult, error) {
			return client.ReserveResult{
				OK:     true,
				Status: 201,
				Response: &client.ReserveResponse{
					SessionID:  "00000000-0000-4000-8000-0000000c8801",
					ExpiresAt:  "2099-01-01T00:00:00.000Z",
					Mode:       checkpoint.GameModeHizliTur,
					Scope:      checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeKarisik},
					ScopeLabel: "Karışık",
					Items: []checkpoint.ReserveItem{
						{
							ItemID:          "it-1",
							SubjectSlug:     "tarih",
							SubjectLabel:    "Tarih",
							TopicSlug:       "tbmm",
							TopicTitle:      "TBMM",
							SectionTitle:    "S1",
							Prompt:          "P1",
							Options:         []string{"A", "B"},
							Shape:           checkpoint.AnswerShapeMetin,
							TimeLimitMs:     10000,
							Href:            "/notlar/tarih/tbmm",
							ServerAnswerKey: checkpoint.ReserveAnswerKey{CorrectIndex: 1},
						},
					},
				},
			}, nil
		}},
		Finalize: fakeFinalizePort{fn: func(_ context.Context, req client.FinalizeRequest) (client.FinalizeResult, error) {
			return client.FinalizeResult{
				OK:     true,
				State:  journal.StatusConfirmed,
				Status: 200,
				Response: &client.FinalizeResponse{
					SessionID:           req.SessionID,
					FinalizationVersion: 1,
					Status:              "COMMITTED",
				},
			}, nil
		}},
	}, ctrl, nil)
	if err != nil {
		t.Fatalf("NewTransportAdapter: %v", err)
	}

	sink := &fakeOutboundSink{}
	helloMsg := protocol.RealtimeGameHelloMessage{
		Type:  protocol.TypeHello,
		Token: "opaque.jwt.token",
		Start: protocol.RealtimeGameHelloStart{
			Mode:  protocol.GameCoreGameModeHizliTur,
			Scope: protocol.GameCoreFinalizeScope{Mode: protocol.GameCoreScopeModeKarisik},
		},
	}
	if err := adapter.Hello(ctx, "conn-1", auth.Claims{Sub: "user-sub-1"}, "opaque.jwt.token", helloMsg, sink); err != nil {
		t.Fatalf("Hello: %v", err)
	}
	if adapter.ActiveSessions() != 1 {
		t.Fatalf("expected 1 active session, got %d", adapter.ActiveSessions())
	}

	var idx int64 = 1
	ansMsg := protocol.RealtimeGameAnswerMessage{
		Type:        protocol.TypeAnswer,
		ItemID:      "it-1",
		ChoiceIndex: &idx,
		ClientSeq:   1,
	}
	if err := adapter.HandleMessage(ctx, "conn-1", ansMsg, sink); err != nil {
		t.Fatalf("HandleMessage answer: %v", err)
	}
	if sink.closed != "finished" {
		t.Fatalf("expected sink closed with 'finished', got %q", sink.closed)
	}
}

func TestTransportAdapterUniqueReserveRequestIDsAndTelemetry(t *testing.T) {
	ctx := context.Background()
	var seenIDs []string
	var mu sync.Mutex

	makeAdapter := func(rec *telemetry.Recorder) *TransportAdapter {
		ctrl := drain.NewController(nil)
		adapter, err := NewTransportAdapter(ctx, ManagerConfig{
			Model: ModelConfig{
				NodeID:              "node-test",
				PerNodeCap:          1,
				HandshakeDeadlineMs: 5000,
				GracePeriodMs:       30000,
				LeaseTtlMs:          15000,
				MaxAnswers:          MaxEvidenceAnswers,
			},
			Reserve: fakeReservePort{fn: func(_ context.Context, _ string, req client.ReserveRequest) (client.ReserveResult, error) {
				mu.Lock()
				seenIDs = append(seenIDs, req.ReserveRequestID)
				mu.Unlock()
				return client.ReserveResult{
					OK:     true,
					Status: 201,
					Response: &client.ReserveResponse{
						SessionID:  "00000000-0000-4000-8000-0000000c8802",
						ExpiresAt:  "2099-01-01T00:00:00.000Z",
						Mode:       checkpoint.GameModeHizliTur,
						Scope:      checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeKarisik},
						ScopeLabel: "Karışık",
						Items: []checkpoint.ReserveItem{
							{
								ItemID:          "it-1",
								SubjectSlug:     "tarih",
								SubjectLabel:    "Tarih",
								TopicSlug:       "tbmm",
								TopicTitle:      "TBMM",
								SectionTitle:    "S1",
								Prompt:          "P1",
								Options:         []string{"A", "B"},
								Shape:           checkpoint.AnswerShapeMetin,
								TimeLimitMs:     10000,
								Href:            "/notlar/tarih/tbmm",
								ServerAnswerKey: checkpoint.ReserveAnswerKey{CorrectIndex: 1},
							},
						},
					},
				}, nil
			}},
		}, ctrl, rec)
		if err != nil {
			t.Fatalf("NewTransportAdapter: %v", err)
		}
		return adapter
	}

	helloMsg := protocol.RealtimeGameHelloMessage{
		Type:  protocol.TypeHello,
		Token: "opaque.jwt.token",
		Start: protocol.RealtimeGameHelloStart{
			Mode:  protocol.GameCoreGameModeHizliTur,
			Scope: protocol.GameCoreFinalizeScope{Mode: protocol.GameCoreScopeModeKarisik},
		},
	}

	exp := telemetry.NewInMemoryExporter()
	rec := telemetry.NewRecorder("node-test", exp, nil)
	a1 := makeAdapter(rec)
	a2 := makeAdapter(rec)

	if err := a1.Hello(ctx, "conn-1", auth.Claims{Sub: "same-user"}, "opaque.jwt.token", helloMsg, &fakeOutboundSink{}); err != nil {
		t.Fatalf("a1.Hello: %v", err)
	}
	// Second hello on a1 hits PerNodeCap=1 -> overloaded rejection recorded.
	if err := a1.Hello(ctx, "conn-2", auth.Claims{Sub: "same-user"}, "opaque.jwt.token", helloMsg, &fakeOutboundSink{}); err != nil {
		t.Fatalf("a1.Hello cap+1: %v", err)
	}
	if err := a2.Hello(ctx, "conn-1", auth.Claims{Sub: "same-user"}, "opaque.jwt.token", helloMsg, &fakeOutboundSink{}); err != nil {
		t.Fatalf("a2.Hello: %v", err)
	}

	if len(seenIDs) != 2 {
		t.Fatalf("expected 2 reserve calls, got %d", len(seenIDs))
	}
	if seenIDs[0] == seenIDs[1] || seenIDs[0] == "00000000-0000-4000-9000-000000000001" {
		t.Fatalf("expected distinct non-deterministic reserveRequestIds across adapters, got %v", seenIDs)
	}
	if got := exp.MetricSum(telemetry.MetricOverloadedRejections); got != 1 {
		t.Fatalf("expected 1 overloaded rejection metric, got %v", got)
	}
}
