package lease

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	// DefaultSharingRetryMaxWait bounds Windows sharing-violation retries (D-W12-21, precedent 2a25bffb).
	DefaultSharingRetryMaxWait = 15 * time.Second
	// DefaultSharingMaxRetries caps retry attempts even if the clock hasn't elapsed.
	DefaultSharingMaxRetries = 50
	// DefaultStaleTakeoverLockAge cleans up abandoned .takeover files left by a killed process.
	DefaultStaleTakeoverLockAge = 5 * time.Second
)

var (
	// ErrSharingViolation represents a Windows sharing/access violation or Unix busy-file error.
	ErrSharingViolation = errors.New("lease file sharing violation")
	// ErrRetryBudgetExceeded indicates bounded sharing-violation retries were exhausted.
	ErrRetryBudgetExceeded = errors.New("lease sharing-violation retry budget exceeded")
	// ErrInvalidSessionID indicates an unsafe session identifier for lock-file creation.
	ErrInvalidSessionID = errors.New("invalid lease session id")
)

// Record describes exclusive lease ownership for a live session.
type Record struct {
	SessionID    string `json:"sessionId"`
	OwnerNodeID  string `json:"ownerNodeId"`
	AcquiredAtMs int64  `json:"acquiredAtMs"`
	ExpiresAtMs  int64  `json:"expiresAtMs"`
	Token        string `json:"token,omitempty"`
}

// AcquireResult reports whether the caller acquired/renewed the lease or who currently holds it.
type AcquireResult struct {
	Acquired    bool
	Lease       Record
	HeldBy      string
	ExpiresAtMs int64
}

// Store provides exclusive per-session lease acquisition and release.
type Store interface {
	Acquire(ctx context.Context, sessionID, ownerNodeID string, nowMs, ttlMs int64) (AcquireResult, error)
	Release(ctx context.Context, sessionID, ownerNodeID string) error
	Inspect(ctx context.Context, sessionID string) (Record, bool, error)
	IsHeldBy(ctx context.Context, sessionID, ownerNodeID string, nowMs int64) (bool, error)
}

// MemoryStore is an in-memory concurrency-safe lease store matching W12-S lease.ts semantics.
type MemoryStore struct {
	mu       sync.Mutex
	leases   map[string]Record
	seq      atomic.Int64
	takeover atomic.Int64
}

// NewMemoryStore creates an initialized MemoryStore.
func NewMemoryStore() *MemoryStore {
	return &MemoryStore{leases: make(map[string]Record)}
}

func (m *MemoryStore) Acquire(ctx context.Context, sessionID, ownerNodeID string, nowMs, ttlMs int64) (AcquireResult, error) {
	if err := ctx.Err(); err != nil {
		return AcquireResult{}, err
	}
	if sessionID == "" {
		return AcquireResult{}, ErrInvalidSessionID
	}
	m.mu.Lock()
	defer m.mu.Unlock()

	if existing, ok := m.leases[sessionID]; ok {
		if existing.OwnerNodeID != ownerNodeID && nowMs < existing.ExpiresAtMs {
			return AcquireResult{
				Acquired:    false,
				HeldBy:      existing.OwnerNodeID,
				ExpiresAtMs: existing.ExpiresAtMs,
			}, nil
		}
		if existing.OwnerNodeID != ownerNodeID && nowMs >= existing.ExpiresAtMs {
			m.takeover.Add(1)
		}
	}
	seq := m.seq.Add(1)
	rec := Record{
		SessionID:    sessionID,
		OwnerNodeID:  ownerNodeID,
		AcquiredAtMs: nowMs,
		ExpiresAtMs:  nowMs + ttlMs,
		Token:        fmt.Sprintf("mem-%s-%d", ownerNodeID, seq),
	}
	m.leases[sessionID] = rec
	return AcquireResult{Acquired: true, Lease: rec}, nil
}

func (m *MemoryStore) Release(ctx context.Context, sessionID, ownerNodeID string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if existing, ok := m.leases[sessionID]; ok && existing.OwnerNodeID == ownerNodeID {
		delete(m.leases, sessionID)
	}
	return nil
}

func (m *MemoryStore) Inspect(ctx context.Context, sessionID string) (Record, bool, error) {
	if err := ctx.Err(); err != nil {
		return Record{}, false, err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	rec, ok := m.leases[sessionID]
	return rec, ok, nil
}

func (m *MemoryStore) IsHeldBy(ctx context.Context, sessionID, ownerNodeID string, nowMs int64) (bool, error) {
	if err := ctx.Err(); err != nil {
		return false, err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	rec, ok := m.leases[sessionID]
	return ok && rec.OwnerNodeID == ownerNodeID && nowMs < rec.ExpiresAtMs, nil
}

// FSOps abstracts lock-file operations so tests can deterministically simulate Windows sharing violations.
type FSOps struct {
	CreateExclusive func(path string, data []byte) error
	ReadFile        func(path string) ([]byte, error)
	Remove          func(path string) error
	StatModTime     func(path string) (time.Time, error)
}

func defaultFSOps() FSOps {
	return FSOps{
		CreateExclusive: func(path string, data []byte) error {
			f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
			if err != nil {
				return err
			}
			_, writeErr := f.Write(data)
			syncErr := f.Sync()
			closeErr := f.Close()
			if writeErr != nil {
				_ = os.Remove(path)
				return writeErr
			}
			if syncErr != nil {
				_ = os.Remove(path)
				return syncErr
			}
			if closeErr != nil {
				_ = os.Remove(path)
				return closeErr
			}
			return nil
		},
		ReadFile: os.ReadFile,
		Remove:   os.Remove,
		StatModTime: func(path string) (time.Time, error) {
			info, err := os.Stat(path)
			if err != nil {
				return time.Time{}, err
			}
			return info.ModTime(), nil
		},
	}
}

// FileStoreConfig configures FileStore retry bounds and optional injectable filesystem/clock hooks.
type FileStoreConfig struct {
	Dir                 string
	SharingRetryMaxWait time.Duration
	MaxRetries          int
	RetryBaseBackoff    time.Duration
	RetryMaxBackoff     time.Duration
	StaleTakeoverAge    time.Duration
	FSOps               *FSOps
	NowFn               func() time.Time
	SleepFn             func(ctx context.Context, d time.Duration) error
}

// FileStore implements local lock-file leases using O_CREATE|O_EXCL with bounded Windows sharing-violation retries.
type FileStore struct {
	dir                 string
	sharingRetryMaxWait time.Duration
	maxRetries          int
	retryBaseBackoff    time.Duration
	retryMaxBackoff     time.Duration
	staleTakeoverAge    time.Duration
	fs                  FSOps
	nowFn               func() time.Time
	sleepFn             func(ctx context.Context, d time.Duration) error

	seq                     atomic.Int64
	sharingViolationRetries atomic.Int64
	takeovers               atomic.Int64
}

// NewFileStore initializes a lock-file lease store in cfg.Dir.
func NewFileStore(cfg FileStoreConfig) (*FileStore, error) {
	if strings.TrimSpace(cfg.Dir) == "" {
		return nil, errors.New("lease directory must be non-empty")
	}
	if err := os.MkdirAll(cfg.Dir, 0o750); err != nil {
		return nil, fmt.Errorf("create lease dir: %w", err)
	}
	maxWait := cfg.SharingRetryMaxWait
	if maxWait <= 0 {
		maxWait = DefaultSharingRetryMaxWait
	}
	maxRetries := cfg.MaxRetries
	if maxRetries <= 0 {
		maxRetries = DefaultSharingMaxRetries
	}
	baseBackoff := cfg.RetryBaseBackoff
	if baseBackoff <= 0 {
		baseBackoff = 5 * time.Millisecond
	}
	maxBackoff := cfg.RetryMaxBackoff
	if maxBackoff <= 0 {
		maxBackoff = 100 * time.Millisecond
	}
	staleAge := cfg.StaleTakeoverAge
	if staleAge <= 0 {
		staleAge = DefaultStaleTakeoverLockAge
	}
	ops := defaultFSOps()
	if cfg.FSOps != nil {
		if cfg.FSOps.CreateExclusive != nil {
			ops.CreateExclusive = cfg.FSOps.CreateExclusive
		}
		if cfg.FSOps.ReadFile != nil {
			ops.ReadFile = cfg.FSOps.ReadFile
		}
		if cfg.FSOps.Remove != nil {
			ops.Remove = cfg.FSOps.Remove
		}
		if cfg.FSOps.StatModTime != nil {
			ops.StatModTime = cfg.FSOps.StatModTime
		}
	}
	nowFn := cfg.NowFn
	if nowFn == nil {
		nowFn = time.Now
	}
	sleepFn := cfg.SleepFn
	if sleepFn == nil {
		sleepFn = func(ctx context.Context, d time.Duration) error {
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
	}
	return &FileStore{
		dir:                 cfg.Dir,
		sharingRetryMaxWait: maxWait,
		maxRetries:          maxRetries,
		retryBaseBackoff:    baseBackoff,
		retryMaxBackoff:     maxBackoff,
		staleTakeoverAge:    staleAge,
		fs:                  ops,
		nowFn:               nowFn,
		sleepFn:             sleepFn,
	}, nil
}

// SharingViolationRetries returns the total bounded sharing-violation retries observed.
func (s *FileStore) SharingViolationRetries() int64 {
	return s.sharingViolationRetries.Load()
}

// Takeovers returns the number of expired-lease takeovers performed.
func (s *FileStore) Takeovers() int64 {
	return s.takeovers.Load()
}

func (s *FileStore) leasePath(sessionID string) (string, error) {
	if sessionID == "" || strings.ContainsAny(sessionID, `/\`) || sessionID == "." || sessionID == ".." || strings.Contains(sessionID, "..") {
		return "", fmt.Errorf("%w: %q", ErrInvalidSessionID, sessionID)
	}
	for _, r := range sessionID {
		if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' || r == '.') {
			return "", fmt.Errorf("%w: %q", ErrInvalidSessionID, sessionID)
		}
	}
	return filepath.Join(s.dir, sessionID+".lease"), nil
}

func (s *FileStore) withSharingRetry(ctx context.Context, op func() error) error {
	start := s.nowFn()
	backoff := s.retryBaseBackoff
	retries := 0

	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		err := op()
		if err == nil {
			return nil
		}
		if !isTransientSharingOrAccessError(err) {
			return err
		}
		if retries >= s.maxRetries || s.nowFn().Sub(start) >= s.sharingRetryMaxWait {
			return fmt.Errorf("%w after %d retries: %v", ErrRetryBudgetExceeded, retries, err)
		}
		retries++
		s.sharingViolationRetries.Add(1)
		if sleepErr := s.sleepFn(ctx, backoff); sleepErr != nil {
			return sleepErr
		}
		backoff *= 2
		if backoff > s.retryMaxBackoff {
			backoff = s.retryMaxBackoff
		}
	}
}

func (s *FileStore) readRecord(ctx context.Context, path string) (Record, bool, error) {
	var raw []byte
	err := s.withSharingRetry(ctx, func() error {
		b, readErr := s.fs.ReadFile(path)
		if readErr != nil {
			if errors.Is(readErr, os.ErrNotExist) {
				raw = nil
				return nil
			}
			return readErr
		}
		raw = b
		return nil
	})
	if err != nil {
		return Record{}, false, err
	}
	if raw == nil {
		return Record{}, false, nil
	}
	var rec Record
	if err := json.Unmarshal(raw, &rec); err != nil {
		return Record{}, false, fmt.Errorf("corrupt lease record: %w", err)
	}
	return rec, true, nil
}

func (s *FileStore) acquireTakeoverGuard(ctx context.Context, guardPath string) (bool, error) {
	payload := []byte(fmt.Sprintf(`{"pid":%d,"ts":%d}`, os.Getpid(), s.nowFn().UnixMilli()))
	acquired := false
	err := s.withSharingRetry(ctx, func() error {
		createErr := s.fs.CreateExclusive(guardPath, payload)
		if createErr == nil {
			acquired = true
			return nil
		}
		if errors.Is(createErr, os.ErrExist) {
			acquired = false
			return nil
		}
		return createErr
	})
	if err != nil {
		return false, err
	}
	if acquired {
		return true, nil
	}
	// Clean up stale guard files left by crashed processes.
	if modTime, statErr := s.fs.StatModTime(guardPath); statErr == nil && s.nowFn().Sub(modTime) > s.staleTakeoverAge {
		_ = s.withSharingRetry(ctx, func() error {
			rmErr := s.fs.Remove(guardPath)
			if errors.Is(rmErr, os.ErrNotExist) {
				return nil
			}
			return rmErr
		})
	}
	return false, nil
}

func (s *FileStore) releaseTakeoverGuard(guardPath string) {
	_ = s.fs.Remove(guardPath)
}

func (s *FileStore) Acquire(ctx context.Context, sessionID, ownerNodeID string, nowMs, ttlMs int64) (AcquireResult, error) {
	if err := ctx.Err(); err != nil {
		return AcquireResult{}, err
	}
	path, err := s.leasePath(sessionID)
	if err != nil {
		return AcquireResult{}, err
	}
	guardPath := path + ".takeover"

	start := s.nowFn()
	retries := 0
	backoff := s.retryBaseBackoff

	for {
		if err := ctx.Err(); err != nil {
			return AcquireResult{}, err
		}

		seq := s.seq.Add(1)
		candidate := Record{
			SessionID:    sessionID,
			OwnerNodeID:  ownerNodeID,
			AcquiredAtMs: nowMs,
			ExpiresAtMs:  nowMs + ttlMs,
			Token:        fmt.Sprintf("fs-%s-%d-%d", ownerNodeID, os.Getpid(), seq),
		}
		encoded, err := json.Marshal(candidate)
		if err != nil {
			return AcquireResult{}, err
		}

		var created bool
		var existConflict bool
		err = s.withSharingRetry(ctx, func() error {
			cErr := s.fs.CreateExclusive(path, encoded)
			if cErr == nil {
				created = true
				return nil
			}
			if errors.Is(cErr, os.ErrExist) {
				existConflict = true
				return nil
			}
			return cErr
		})
		if err != nil {
			return AcquireResult{}, err
		}
		if created {
			return AcquireResult{Acquired: true, Lease: candidate}, nil
		}
		if !existConflict {
			continue
		}

		// Lease file exists: inspect owner and expiry.
		existing, ok, err := s.readRecord(ctx, path)
		if err != nil {
			return AcquireResult{}, err
		}
		if !ok {
			// Removed concurrently between CreateExclusive and ReadFile; loop to retry exclusive create.
			if retries >= s.maxRetries || s.nowFn().Sub(start) >= s.sharingRetryMaxWait {
				return AcquireResult{}, ErrRetryBudgetExceeded
			}
			retries++
			continue
		}

		if existing.OwnerNodeID != ownerNodeID && nowMs < existing.ExpiresAtMs {
			return AcquireResult{
				Acquired:    false,
				HeldBy:      existing.OwnerNodeID,
				ExpiresAtMs: existing.ExpiresAtMs,
			}, nil
		}

		// Either same-owner renewal or expired-lease takeover: serialize replacement via .takeover guard.
		guardWon, err := s.acquireTakeoverGuard(ctx, guardPath)
		if err != nil {
			return AcquireResult{}, err
		}
		if !guardWon {
			if retries >= s.maxRetries || s.nowFn().Sub(start) >= s.sharingRetryMaxWait {
				// Re-inspect: if someone else just acquired a valid lease, report conflict instead of budget error.
				if cur, ok2, _ := s.readRecord(ctx, path); ok2 && cur.OwnerNodeID != ownerNodeID && nowMs < cur.ExpiresAtMs {
					return AcquireResult{Acquired: false, HeldBy: cur.OwnerNodeID, ExpiresAtMs: cur.ExpiresAtMs}, nil
				}
				return AcquireResult{}, ErrRetryBudgetExceeded
			}
			retries++
			if sleepErr := s.sleepFn(ctx, backoff); sleepErr != nil {
				return AcquireResult{}, sleepErr
			}
			backoff *= 2
			if backoff > s.retryMaxBackoff {
				backoff = s.retryMaxBackoff
			}
			continue
		}

		res, retryLoop, opErr := func() (AcquireResult, bool, error) {
			defer s.releaseTakeoverGuard(guardPath)

			cur, exists, readErr := s.readRecord(ctx, path)
			if readErr != nil {
				return AcquireResult{}, false, readErr
			}
			if exists {
				if cur.OwnerNodeID != ownerNodeID && nowMs < cur.ExpiresAtMs {
					return AcquireResult{
						Acquired:    false,
						HeldBy:      cur.OwnerNodeID,
						ExpiresAtMs: cur.ExpiresAtMs,
					}, false, nil
				}
				if rmErr := s.withSharingRetry(ctx, func() error {
					rErr := s.fs.Remove(path)
					if errors.Is(rErr, os.ErrNotExist) {
						return nil
					}
					return rErr
				}); rmErr != nil {
					return AcquireResult{}, false, rmErr
				}
				if cur.OwnerNodeID != ownerNodeID {
					s.takeovers.Add(1)
				}
			}

			var createdInGuard bool
			if cErr := s.withSharingRetry(ctx, func() error {
				err := s.fs.CreateExclusive(path, encoded)
				if err == nil {
					createdInGuard = true
					return nil
				}
				if errors.Is(err, os.ErrExist) {
					return nil
				}
				return err
			}); cErr != nil {
				return AcquireResult{}, false, cErr
			}
			if createdInGuard {
				return AcquireResult{Acquired: true, Lease: candidate}, false, nil
			}
			return AcquireResult{}, true, nil
		}()
		if opErr != nil {
			return AcquireResult{}, opErr
		}
		if !retryLoop {
			return res, nil
		}
		if retries >= s.maxRetries || s.nowFn().Sub(start) >= s.sharingRetryMaxWait {
			return AcquireResult{}, ErrRetryBudgetExceeded
		}
		retries++
	}
}

func (s *FileStore) Release(ctx context.Context, sessionID, ownerNodeID string) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	path, err := s.leasePath(sessionID)
	if err != nil {
		return err
	}
	guardPath := path + ".takeover"
	guardWon, err := s.acquireTakeoverGuard(ctx, guardPath)
	if err != nil {
		return err
	}
	if !guardWon {
		// Another node is taking over; inspect and exit cleanly if not ours.
		existing, ok, readErr := s.readRecord(ctx, path)
		if readErr != nil || !ok || existing.OwnerNodeID != ownerNodeID {
			return readErr
		}
		return s.withSharingRetry(ctx, func() error {
			rmErr := s.fs.Remove(path)
			if errors.Is(rmErr, os.ErrNotExist) {
				return nil
			}
			return rmErr
		})
	}
	defer s.releaseTakeoverGuard(guardPath)

	existing, ok, err := s.readRecord(ctx, path)
	if err != nil || !ok || existing.OwnerNodeID != ownerNodeID {
		return err
	}
	return s.withSharingRetry(ctx, func() error {
		rmErr := s.fs.Remove(path)
		if errors.Is(rmErr, os.ErrNotExist) {
			return nil
		}
		return rmErr
	})
}

func (s *FileStore) Inspect(ctx context.Context, sessionID string) (Record, bool, error) {
	if err := ctx.Err(); err != nil {
		return Record{}, false, err
	}
	path, err := s.leasePath(sessionID)
	if err != nil {
		return Record{}, false, err
	}
	return s.readRecord(ctx, path)
}

func (s *FileStore) IsHeldBy(ctx context.Context, sessionID, ownerNodeID string, nowMs int64) (bool, error) {
	rec, ok, err := s.Inspect(ctx, sessionID)
	if err != nil || !ok {
		return false, err
	}
	return rec.OwnerNodeID == ownerNodeID && nowMs < rec.ExpiresAtMs, nil
}
