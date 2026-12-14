package journal

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	// StatusPendingConfirmation indicates the finalize has not reached a terminal 2xx/4xx response yet (§RT23).
	StatusPendingConfirmation = "pending_confirmation"
	// StatusConfirmed indicates Game Core confirmed COMMITTED or ALREADY_COMMITTED.
	StatusConfirmed = "confirmed"
	// StatusRejected indicates Game Core returned a terminal 4xx failure.
	StatusRejected = "rejected"
	// StatusUnconfirmed indicates Go-side retry cutoff was reached without a terminal response (D-W12-9).
	StatusUnconfirmed = "unconfirmed"

	// DefaultMaxRetryAttempts is the default Go-side retry cutoff when none is configured.
	DefaultMaxRetryAttempts = 10
	journalFileName         = "finalize-journal.jsonl"
)

var (
	// ErrEntryNotFound indicates no finalize journal entry exists for the session.
	ErrEntryNotFound = errors.New("finalize journal entry not found")
	// ErrSessionTombstoned indicates the session was safe-terminated and tombstoned (D-W12-8).
	ErrSessionTombstoned = errors.New("session is tombstoned and cannot be finalized")
	// ErrBodyMismatch indicates an attempt to enqueue a different finalize body for an existing entry.
	ErrBodyMismatch = errors.New("finalize body mismatch for existing journal entry")
)

// Entry tracks the durable finalize state for a single session.
type Entry struct {
	SessionID   string `json:"sessionId"`
	BodyText    string `json:"bodyText"`
	State       string `json:"state"`
	Attempts    int    `json:"attempts"`
	LastError   string `json:"lastError,omitempty"`
	HTTPStatus  int    `json:"httpStatus,omitempty"`
	CreatedAtMs int64  `json:"createdAtMs"`
	UpdatedAtMs int64  `json:"updatedAtMs"`
}

// Tombstone records a safe-terminated session so no rebinding/restarting node ever finalizes it (D-W12-8).
type Tombstone struct {
	SessionID      string `json:"sessionId"`
	Reason         string `json:"reason"`
	TombstonedAtMs int64  `json:"tombstonedAtMs"`
}

// Config configures the append-only finalize and tombstone journal.
type Config struct {
	Dir              string
	MaxRetryAttempts int
	MaxRetryDuration time.Duration
}

type walRecord struct {
	Op          string `json:"op"`
	SessionID   string `json:"sessionId"`
	BodyText    string `json:"bodyText,omitempty"`
	State       string `json:"state,omitempty"`
	Attempts    int    `json:"attempts,omitempty"`
	LastError   string `json:"lastError,omitempty"`
	HTTPStatus  int    `json:"httpStatus,omitempty"`
	Reason      string `json:"reason,omitempty"`
	TimestampMs int64  `json:"timestampMs"`
}

// Journal is a concurrency-safe, append-only finalize and tombstone journal.
type Journal struct {
	mu               sync.Mutex
	dir              string
	filePath         string
	file             *os.File
	maxRetryAttempts int
	maxRetryDuration time.Duration

	entries    map[string]Entry
	tombstones map[string]Tombstone
}

// Open initializes a Journal, replaying any persisted append-only WAL records from cfg.Dir.
// When cfg.Dir is empty, the journal operates in-memory only.
func Open(cfg Config) (*Journal, error) {
	maxAttempts := cfg.MaxRetryAttempts
	if maxAttempts <= 0 {
		maxAttempts = DefaultMaxRetryAttempts
	}

	j := &Journal{
		dir:              strings.TrimSpace(cfg.Dir),
		maxRetryAttempts: maxAttempts,
		maxRetryDuration: cfg.MaxRetryDuration,
		entries:          make(map[string]Entry),
		tombstones:       make(map[string]Tombstone),
	}

	if j.dir == "" {
		return j, nil
	}

	if err := os.MkdirAll(j.dir, 0o750); err != nil {
		return nil, fmt.Errorf("create journal dir: %w", err)
	}
	j.filePath = filepath.Join(j.dir, journalFileName)

	if err := j.replay(); err != nil {
		return nil, err
	}

	f, err := os.OpenFile(j.filePath, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return nil, fmt.Errorf("open journal file: %w", err)
	}
	j.file = f
	return j, nil
}

func (j *Journal) replay() error {
	raw, err := os.ReadFile(j.filePath)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return fmt.Errorf("read journal file: %w", err)
	}

	// If the process crashed mid-line before trailing newline, ignore only an incomplete final line.
	hasTrailingNewline := len(raw) == 0 || raw[len(raw)-1] == '\n'
	lines := bytes.Split(raw, []byte("\n"))
	for i, line := range lines {
		trimmed := bytes.TrimSpace(line)
		if len(trimmed) == 0 {
			continue
		}
		isLast := i == len(lines)-1
		var rec walRecord
		if err := json.Unmarshal(trimmed, &rec); err != nil {
			if isLast && !hasTrailingNewline {
				break
			}
			return fmt.Errorf("corrupt journal line %d: %w", i+1, err)
		}
		j.applyRecord(rec)
	}
	return nil
}

func (j *Journal) applyRecord(rec walRecord) {
	switch rec.Op {
	case "enqueue":
		if _, exists := j.entries[rec.SessionID]; exists {
			return
		}
		j.entries[rec.SessionID] = Entry{
			SessionID:   rec.SessionID,
			BodyText:    rec.BodyText,
			State:       StatusPendingConfirmation,
			Attempts:    0,
			CreatedAtMs: rec.TimestampMs,
			UpdatedAtMs: rec.TimestampMs,
		}
	case "attempt_failure":
		e, ok := j.entries[rec.SessionID]
		if !ok {
			return
		}
		e.Attempts = rec.Attempts
		e.LastError = rec.LastError
		e.State = rec.State
		e.UpdatedAtMs = rec.TimestampMs
		j.entries[rec.SessionID] = e
	case "confirmed":
		e, ok := j.entries[rec.SessionID]
		if !ok {
			return
		}
		e.State = StatusConfirmed
		e.HTTPStatus = rec.HTTPStatus
		e.LastError = ""
		e.UpdatedAtMs = rec.TimestampMs
		j.entries[rec.SessionID] = e
	case "rejected":
		e, ok := j.entries[rec.SessionID]
		if !ok {
			return
		}
		e.State = StatusRejected
		e.HTTPStatus = rec.HTTPStatus
		e.LastError = rec.LastError
		e.UpdatedAtMs = rec.TimestampMs
		j.entries[rec.SessionID] = e
	case "tombstone":
		j.tombstones[rec.SessionID] = Tombstone{
			SessionID:      rec.SessionID,
			Reason:         rec.Reason,
			TombstonedAtMs: rec.TimestampMs,
		}
	}
}

func (j *Journal) appendRecord(rec walRecord) error {
	if j.file != nil {
		line, err := json.Marshal(rec)
		if err != nil {
			return fmt.Errorf("marshal journal record: %w", err)
		}
		line = append(line, '\n')
		w := bufio.NewWriter(j.file)
		if _, err := w.Write(line); err != nil {
			return fmt.Errorf("write journal record: %w", err)
		}
		if err := w.Flush(); err != nil {
			return fmt.Errorf("flush journal record: %w", err)
		}
		if err := j.file.Sync(); err != nil {
			return fmt.Errorf("sync journal file: %w", err)
		}
	}
	j.applyRecord(rec)
	return nil
}

// EnqueueFinalize durably records a finalize payload before the first HTTP request.
func (j *Journal) EnqueueFinalize(sessionID, bodyText string, nowMs int64) (Entry, error) {
	j.mu.Lock()
	defer j.mu.Unlock()

	if _, tombstoned := j.tombstones[sessionID]; tombstoned {
		return Entry{}, fmt.Errorf("%w: %s", ErrSessionTombstoned, sessionID)
	}
	if existing, ok := j.entries[sessionID]; ok {
		if existing.BodyText != bodyText {
			return Entry{}, fmt.Errorf("%w: session %s", ErrBodyMismatch, sessionID)
		}
		return existing, nil
	}
	rec := walRecord{
		Op:          "enqueue",
		SessionID:   sessionID,
		BodyText:    bodyText,
		State:       StatusPendingConfirmation,
		TimestampMs: nowMs,
	}
	if err := j.appendRecord(rec); err != nil {
		return Entry{}, err
	}
	return j.entries[sessionID], nil
}

// RecordAttemptFailure increments attempt count and transitions to StatusUnconfirmed when the Go-side cutoff is reached.
func (j *Journal) RecordAttemptFailure(sessionID, errMsg string, nowMs int64) (Entry, error) {
	j.mu.Lock()
	defer j.mu.Unlock()

	existing, ok := j.entries[sessionID]
	if !ok {
		return Entry{}, fmt.Errorf("%w: %s", ErrEntryNotFound, sessionID)
	}
	if existing.State == StatusConfirmed || existing.State == StatusRejected {
		return existing, nil
	}

	nextAttempts := existing.Attempts + 1
	nextState := StatusPendingConfirmation
	if nextAttempts >= j.maxRetryAttempts ||
		(j.maxRetryDuration > 0 && nowMs-existing.CreatedAtMs >= j.maxRetryDuration.Milliseconds()) {
		nextState = StatusUnconfirmed
	}

	rec := walRecord{
		Op:          "attempt_failure",
		SessionID:   sessionID,
		State:       nextState,
		Attempts:    nextAttempts,
		LastError:   errMsg,
		TimestampMs: nowMs,
	}
	if err := j.appendRecord(rec); err != nil {
		return Entry{}, err
	}
	return j.entries[sessionID], nil
}

// MarkConfirmed marks a session's finalize entry as terminally confirmed (2xx).
func (j *Journal) MarkConfirmed(sessionID string, httpStatus int, nowMs int64) error {
	j.mu.Lock()
	defer j.mu.Unlock()

	if _, ok := j.entries[sessionID]; !ok {
		return fmt.Errorf("%w: %s", ErrEntryNotFound, sessionID)
	}
	return j.appendRecord(walRecord{
		Op:          "confirmed",
		SessionID:   sessionID,
		State:       StatusConfirmed,
		HTTPStatus:  httpStatus,
		TimestampMs: nowMs,
	})
}

// MarkRejected marks a session's finalize entry as terminally rejected (4xx).
func (j *Journal) MarkRejected(sessionID string, httpStatus int, errMsg string, nowMs int64) error {
	j.mu.Lock()
	defer j.mu.Unlock()

	if _, ok := j.entries[sessionID]; !ok {
		return fmt.Errorf("%w: %s", ErrEntryNotFound, sessionID)
	}
	return j.appendRecord(walRecord{
		Op:          "rejected",
		SessionID:   sessionID,
		State:       StatusRejected,
		HTTPStatus:  httpStatus,
		LastError:   errMsg,
		TimestampMs: nowMs,
	})
}

// WriteTombstone durably records a safe-terminated tombstone for sessionID (D-W12-8).
func (j *Journal) WriteTombstone(sessionID, reason string, nowMs int64) error {
	j.mu.Lock()
	defer j.mu.Unlock()

	return j.appendRecord(walRecord{
		Op:          "tombstone",
		SessionID:   sessionID,
		Reason:      reason,
		TimestampMs: nowMs,
	})
}

// HasTombstone reports whether sessionID has been safe-terminated and tombstoned.
func (j *Journal) HasTombstone(sessionID string) (Tombstone, bool) {
	j.mu.Lock()
	defer j.mu.Unlock()
	tb, ok := j.tombstones[sessionID]
	return tb, ok
}

// Get returns the current journal entry for sessionID.
func (j *Journal) Get(sessionID string) (Entry, bool) {
	j.mu.Lock()
	defer j.mu.Unlock()
	e, ok := j.entries[sessionID]
	return e, ok
}

// Pending returns all entries currently in StatusPendingConfirmation sorted by SessionID.
func (j *Journal) Pending() []Entry {
	return j.filterByState(StatusPendingConfirmation)
}

// Unconfirmed returns all entries that exhausted the Go-side retry cutoff (StatusUnconfirmed) sorted by SessionID.
func (j *Journal) Unconfirmed() []Entry {
	return j.filterByState(StatusUnconfirmed)
}

func (j *Journal) filterByState(state string) []Entry {
	j.mu.Lock()
	defer j.mu.Unlock()
	out := make([]Entry, 0)
	for _, e := range j.entries {
		if e.State == state {
			out = append(out, e)
		}
	}
	sort.Slice(out, func(i, k int) bool { return out[i].SessionID < out[k].SessionID })
	return out
}

// All returns all entries currently tracked in the journal sorted by SessionID.
func (j *Journal) All() []Entry {
	j.mu.Lock()
	defer j.mu.Unlock()
	out := make([]Entry, 0, len(j.entries))
	for _, e := range j.entries {
		out = append(out, e)
	}
	sort.Slice(out, func(i, k int) bool { return out[i].SessionID < out[k].SessionID })
	return out
}

// Close flushes and closes the underlying append-only file handle if backed by disk.
func (j *Journal) Close() error {
	j.mu.Lock()
	defer j.mu.Unlock()
	if j.file == nil {
		return nil
	}
	err := j.file.Close()
	j.file = nil
	return err
}
