package journal

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestJournalCrashRestartRecoveryAndRetryCutoff(t *testing.T) {
	dir := t.TempDir()

	j1, err := Open(Config{Dir: dir, MaxRetryAttempts: 3})
	if err != nil {
		t.Fatalf("Open j1: %v", err)
	}

	body := `{"sessionId":"sess-1","finalizationVersion":1,"source":"realtime-game","evidence":{"answers":[]},"requestedAt":"2026-11-20T12:00:00.000Z"}`
	e, err := j1.EnqueueFinalize("sess-1", body, 1000)
	if err != nil {
		t.Fatalf("EnqueueFinalize: %v", err)
	}
	if e.State != StatusPendingConfirmation || e.Attempts != 0 {
		t.Fatalf("unexpected initial entry: %+v", e)
	}

	// Simulate 2 transient failures before crash.
	if e, err = j1.RecordAttemptFailure("sess-1", "timeout", 1100); err != nil {
		t.Fatalf("RecordAttemptFailure 1: %v", err)
	}
	if e.State != StatusPendingConfirmation || e.Attempts != 1 {
		t.Fatalf("expected pending_confirmation after attempt 1, got %+v", e)
	}
	if e, err = j1.RecordAttemptFailure("sess-1", "http 503", 1200); err != nil {
		t.Fatalf("RecordAttemptFailure 2: %v", err)
	}
	if e.State != StatusPendingConfirmation || e.Attempts != 2 {
		t.Fatalf("expected pending_confirmation after attempt 2, got %+v", e)
	}

	// Write tombstone for a safe-terminated session.
	if err := j1.WriteTombstone("sess-tomb", "rebind-grace-expired", 1300); err != nil {
		t.Fatalf("WriteTombstone: %v", err)
	}
	if err := j1.Close(); err != nil {
		t.Fatalf("Close j1: %v", err)
	}

	// Simulate partial trailing line crash before reopening.
	walPath := filepath.Join(dir, journalFileName)
	f, err := os.OpenFile(walPath, os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		t.Fatalf("OpenFile append partial: %v", err)
	}
	_, _ = f.WriteString(`{"op":"enqueue","sessionId":"partial-crash`)
	_ = f.Close()

	// Reopen on same directory (crash recovery).
	j2, err := Open(Config{Dir: dir, MaxRetryAttempts: 3})
	if err != nil {
		t.Fatalf("Open j2: %v", err)
	}
	defer j2.Close()

	pending := j2.Pending()
	if len(pending) != 1 || pending[0].SessionID != "sess-1" || pending[0].Attempts != 2 || pending[0].BodyText != body {
		t.Fatalf("expected recovered pending entry for sess-1, got %+v", pending)
	}

	tb, hasTomb := j2.HasTombstone("sess-tomb")
	if !hasTomb || tb.Reason != "rebind-grace-expired" {
		t.Fatalf("expected recovered tombstone, got ok=%v tb=%+v", hasTomb, tb)
	}

	// Tombstoned session cannot be enqueued for finalize.
	if _, err := j2.EnqueueFinalize("sess-tomb", body, 1400); !errors.Is(err, ErrSessionTombstoned) {
		t.Fatalf("expected ErrSessionTombstoned, got %v", err)
	}

	// 3rd attempt hits MaxRetryAttempts=3 -> transitions to StatusUnconfirmed and stays reported.
	e3, err := j2.RecordAttemptFailure("sess-1", "http 502", 1500)
	if err != nil {
		t.Fatalf("RecordAttemptFailure 3: %v", err)
	}
	if e3.State != StatusUnconfirmed || e3.Attempts != 3 {
		t.Fatalf("expected unconfirmed after cutoff, got %+v", e3)
	}
	if len(j2.Pending()) != 0 {
		t.Fatalf("expected 0 pending after cutoff, got %+v", j2.Pending())
	}
	unconfirmed := j2.Unconfirmed()
	if len(unconfirmed) != 1 || unconfirmed[0].SessionID != "sess-1" {
		t.Fatalf("expected 1 unconfirmed entry, got %+v", unconfirmed)
	}
}

func TestJournalTimeCutoffAndTerminalTransitions(t *testing.T) {
	j, err := Open(Config{
		MaxRetryAttempts: 100,
		MaxRetryDuration: 5 * time.Second,
	})
	if err != nil {
		t.Fatalf("Open memory: %v", err)
	}
	defer j.Close()

	if _, err := j.EnqueueFinalize("s-confirm", `{"a":1}`, 10_000); err != nil {
		t.Fatalf("Enqueue s-confirm: %v", err)
	}
	if err := j.MarkConfirmed("s-confirm", 200, 10_100); err != nil {
		t.Fatalf("MarkConfirmed: %v", err)
	}
	gotC, _ := j.Get("s-confirm")
	if gotC.State != StatusConfirmed || len(j.Pending()) != 0 {
		t.Fatalf("expected confirmed and not pending: %+v", gotC)
	}

	if _, err := j.EnqueueFinalize("s-reject", `{"b":2}`, 10_000); err != nil {
		t.Fatalf("Enqueue s-reject: %v", err)
	}
	if err := j.MarkRejected("s-reject", 409, "FINALIZATION_CONFLICT", 10_200); err != nil {
		t.Fatalf("MarkRejected: %v", err)
	}
	gotR, _ := j.Get("s-reject")
	if gotR.State != StatusRejected || gotR.HTTPStatus != 409 {
		t.Fatalf("expected rejected 409: %+v", gotR)
	}

	if _, err := j.EnqueueFinalize("s-dur", `{"c":3}`, 10_000); err != nil {
		t.Fatalf("Enqueue s-dur: %v", err)
	}
	eDur, err := j.RecordAttemptFailure("s-dur", "timeout", 15_000)
	if err != nil {
		t.Fatalf("RecordAttemptFailure time cutoff: %v", err)
	}
	if eDur.State != StatusUnconfirmed {
		t.Fatalf("expected StatusUnconfirmed on duration cutoff, got %+v", eDur)
	}
}
