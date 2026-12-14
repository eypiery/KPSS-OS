package checkpoint

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func sampleCheckpoint() Checkpoint {
	subj := "tarih"
	qid := "q-tarih-01"
	var sel int64 = 1
	return Checkpoint{
		SessionID:       "00000000-0000-4000-8000-0000000c1201",
		UserID:          "00000000-0000-4000-8000-000000001201",
		Mode:            GameModeHizliTur,
		Scope:           FinalizeScope{Mode: ScopeModeDers, SubjectSlug: &subj},
		ScopeLabel:      "TARIH Turu",
		ResumeTokenHash: HashResumeToken("rtok_00000001_0000000000004000"),
		ExpiresAt:       "2026-11-20T12:30:00.000Z",
		CheckpointedAt:  "2026-11-20T12:01:00.000Z",
		CurrentIndex:    1,
		Combo:           1,
		Score:           100,
		Items: []ServerItem{
			{
				ItemID:       "hizli-tur:tarih:item-01",
				QuestionID:   &qid,
				SubjectSlug:  "tarih",
				SubjectLabel: "Tarih",
				TopicSlug:    "tbmm",
				TopicTitle:   "I. TBMM Dönemi",
				SectionTitle: "Yasama Yetkisi",
				Prompt:       "Soru #1",
				Options:      []string{"1919", "1920", "1921", "1922"},
				CorrectIndex: 1,
				Shape:        AnswerShapeYil,
				TimeLimitMs:  15000,
				Href:         "/notlar/tarih/tbmm",
			},
		},
		Evidence: FinalizeEvidence{
			Answers: []FinalizeEvidenceAnswer{
				{ItemID: "hizli-tur:tarih:item-01", SelectedIndex: &sel, ElapsedMs: 1000},
			},
		},
		Status: StatusActive,
	}
}

func TestHashDomainStateMatchesAcrossNodesAndTimestamps(t *testing.T) {
	cp1 := sampleCheckpoint()
	cp2 := sampleCheckpoint()
	cp2.CheckpointedAt = "2026-11-20T12:05:30.456Z"

	h1, err := HashDomainState(cp1)
	if err != nil {
		t.Fatalf("HashDomainState(cp1): %v", err)
	}
	h2, err := HashDomainState(cp2)
	if err != nil {
		t.Fatalf("HashDomainState(cp2): %v", err)
	}
	if h1 != h2 {
		t.Fatalf("expected identical domain hash across checkpointedAt changes, got %s vs %s", h1, h2)
	}

	cp2.Score = 200
	h3, err := HashDomainState(cp2)
	if err != nil {
		t.Fatalf("HashDomainState(modified): %v", err)
	}
	if h3 == h1 {
		t.Fatalf("expected domain hash to change when score changed")
	}
}

func TestToQuestionItemStripsAnswerKey(t *testing.T) {
	cp := sampleCheckpoint()
	q := ToQuestionItem(cp.Items[0])
	if q.ItemID != cp.Items[0].ItemID || len(q.Options) != 4 {
		t.Fatalf("unexpected QuestionItem fields: %+v", q)
	}
	canon, err := CanonicalJSON(q)
	if err != nil {
		t.Fatalf("CanonicalJSON(q): %v", err)
	}
	if strings.Contains(canon, "correctIndex") {
		t.Fatalf("QuestionItem leaked correctIndex: %s", canon)
	}
}

func TestMemoryStoreRoundTripAndIsolation(t *testing.T) {
	ctx := context.Background()
	store := NewMemoryStore()
	cp := sampleCheckpoint()

	if err := store.Save(ctx, cp); err != nil {
		t.Fatalf("Save: %v", err)
	}
	cp.Items[0].Options[0] = "MUTATED"

	loaded, ok, err := store.Load(ctx, cp.SessionID)
	if err != nil || !ok {
		t.Fatalf("Load: ok=%v err=%v", ok, err)
	}
	if loaded.Items[0].Options[0] != "1919" {
		t.Fatalf("expected deep-copied isolation, got %s", loaded.Items[0].Options[0])
	}
	list, err := store.List(ctx)
	if err != nil || len(list) != 1 {
		t.Fatalf("List: len=%d err=%v", len(list), err)
	}
	if err := store.Delete(ctx, cp.SessionID); err != nil {
		t.Fatalf("Delete: %v", err)
	}
	_, ok, err = store.Load(ctx, cp.SessionID)
	if err != nil || ok {
		t.Fatalf("expected missing after delete, ok=%v err=%v", ok, err)
	}
}

func TestFileStoreRoundTripAndTamperDetection(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	store, err := NewFileStore(dir)
	if err != nil {
		t.Fatalf("NewFileStore: %v", err)
	}
	cp := sampleCheckpoint()
	if err := store.Save(ctx, cp); err != nil {
		t.Fatalf("Save: %v", err)
	}

	// Re-open on same directory to simulate node restart / another node reading shared dir.
	store2, err := NewFileStore(dir)
	if err != nil {
		t.Fatalf("NewFileStore(reopen): %v", err)
	}
	loaded, ok, err := store2.Load(ctx, cp.SessionID)
	if err != nil || !ok {
		t.Fatalf("Load: ok=%v err=%v", ok, err)
	}
	hOrig, _ := HashDomainState(cp)
	hLoaded, _ := HashDomainState(loaded)
	if hOrig != hLoaded {
		t.Fatalf("hash mismatch across FileStore save/load: %s vs %s", hOrig, hLoaded)
	}

	// Overwrite checkpoint cleanly.
	cp.CurrentIndex = 2
	cp.Score = 225
	if err := store.Save(ctx, cp); err != nil {
		t.Fatalf("Save overwrite: %v", err)
	}
	loaded2, ok, err := store2.Load(ctx, cp.SessionID)
	if err != nil || !ok || loaded2.Score != 225 {
		t.Fatalf("expected overwritten score 225, got ok=%v score=%d err=%v", ok, loaded2.Score, err)
	}

	// Tamper with persisted file -> ErrIntegrityMismatch.
	filePath := filepath.Join(dir, cp.SessionID+".json")
	raw, err := os.ReadFile(filePath)
	if err != nil {
		t.Fatalf("ReadFile: %v", err)
	}
	tampered := strings.Replace(string(raw), `"score": 225`, `"score": 9999`, 1)
	if err := os.WriteFile(filePath, []byte(tampered), 0o600); err != nil {
		t.Fatalf("WriteFile tampered: %v", err)
	}
	_, _, err = store2.Load(ctx, cp.SessionID)
	if !errors.Is(err, ErrIntegrityMismatch) {
		t.Fatalf("expected ErrIntegrityMismatch on tampered file, got %v", err)
	}
}
