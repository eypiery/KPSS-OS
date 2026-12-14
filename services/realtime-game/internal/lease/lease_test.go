package lease

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestMemoryStoreAcquireRenewTakeoverRelease(t *testing.T) {
	ctx := context.Background()
	store := NewMemoryStore()

	res1, err := store.Acquire(ctx, "sess-1", "node-1", 1000, 5000)
	if err != nil || !res1.Acquired {
		t.Fatalf("expected node-1 acquire, got %+v err=%v", res1, err)
	}

	// Different node before expiry is rejected.
	res2, err := store.Acquire(ctx, "sess-1", "node-2", 4000, 5000)
	if err != nil || res2.Acquired || res2.HeldBy != "node-1" {
		t.Fatalf("expected node-2 conflict, got %+v err=%v", res2, err)
	}

	// Same node renews.
	res3, err := store.Acquire(ctx, "sess-1", "node-1", 4500, 5000)
	if err != nil || !res3.Acquired || res3.Lease.ExpiresAtMs != 9500 {
		t.Fatalf("expected node-1 renewal, got %+v err=%v", res3, err)
	}

	// Non-owner release is a no-op.
	if err := store.Release(ctx, "sess-1", "node-2"); err != nil {
		t.Fatalf("Release non-owner: %v", err)
	}
	held, err := store.IsHeldBy(ctx, "sess-1", "node-1", 6000)
	if err != nil || !held {
		t.Fatalf("expected node-1 still holding, held=%v err=%v", held, err)
	}

	// Takeover after expiry succeeds.
	res4, err := store.Acquire(ctx, "sess-1", "node-2", 9500, 5000)
	if err != nil || !res4.Acquired || res4.Lease.OwnerNodeID != "node-2" {
		t.Fatalf("expected node-2 takeover after expiry, got %+v err=%v", res4, err)
	}
}

func TestFileStoreAcquireTakeoverAndConcurrentContention(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()

	storeA, err := NewFileStore(FileStoreConfig{
		Dir:                 dir,
		SharingRetryMaxWait: 2 * time.Second,
		RetryBaseBackoff:    time.Millisecond,
	})
	if err != nil {
		t.Fatalf("NewFileStore A: %v", err)
	}
	storeB, err := NewFileStore(FileStoreConfig{
		Dir:                 dir,
		SharingRetryMaxWait: 2 * time.Second,
		RetryBaseBackoff:    time.Millisecond,
	})
	if err != nil {
		t.Fatalf("NewFileStore B: %v", err)
	}

	// Concurrent acquire race: 24 goroutines for one session -> exactly 1 succeeds.
	const workers = 24
	var wg sync.WaitGroup
	var winners atomic.Int32
	var errs atomic.Int32
	startGate := make(chan struct{})

	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			nodeID := "node-race-" + string(rune('a'+idx))
			st := storeA
			if idx%2 == 1 {
				st = storeB
			}
			<-startGate
			res, acqErr := st.Acquire(ctx, "sess-concurrent", nodeID, 10_000, 15_000)
			if acqErr != nil {
				errs.Add(1)
				return
			}
			if res.Acquired {
				winners.Add(1)
			}
		}(i)
	}
	close(startGate)
	wg.Wait()

	if errs.Load() != 0 {
		t.Fatalf("unexpected concurrent acquire errors: %d", errs.Load())
	}
	if winners.Load() != 1 {
		t.Fatalf("expected exactly 1 concurrent lease winner, got %d", winners.Load())
	}

	// Simulate node crash leaving an expired lease on disk -> another node takes over cleanly.
	resDead, err := storeA.Acquire(ctx, "sess-crash", "dead-node", 1000, 5000)
	if err != nil || !resDead.Acquired {
		t.Fatalf("Acquire dead-node: %+v err=%v", resDead, err)
	}

	// Before expiry, storeB is refused.
	beforeExpiry, err := storeB.Acquire(ctx, "sess-crash", "live-node", 5999, 5000)
	if err != nil || beforeExpiry.Acquired || beforeExpiry.HeldBy != "dead-node" {
		t.Fatalf("expected conflict before expiry, got %+v err=%v", beforeExpiry, err)
	}

	// After expiry, two contenders race to take over -> exactly 1 wins.
	var takeoverWinners atomic.Int32
	var takeoverWg sync.WaitGroup
	takeoverGate := make(chan struct{})
	for i := 0; i < 8; i++ {
		takeoverWg.Add(1)
		go func(idx int) {
			defer takeoverWg.Done()
			nodeID := "takeover-node-" + string(rune('a'+idx))
			<-takeoverGate
			res, acqErr := storeB.Acquire(ctx, "sess-crash", nodeID, 6000, 10_000)
			if acqErr == nil && res.Acquired {
				takeoverWinners.Add(1)
			}
		}(i)
	}
	close(takeoverGate)
	takeoverWg.Wait()

	if takeoverWinners.Load() != 1 {
		t.Fatalf("expected exactly 1 takeover winner after expiry, got %d", takeoverWinners.Load())
	}
	if storeB.Takeovers() < 1 {
		t.Fatalf("expected takeover counter >= 1, got %d", storeB.Takeovers())
	}
}

func TestFileStoreSharingViolationRetryBoundedAndCounted(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()

	// Case 1: 3 transient sharing violations followed by success -> retry counter == 3.
	var injectedCalls atomic.Int32
	realStore, err := NewFileStore(FileStoreConfig{
		Dir:                 dir,
		SharingRetryMaxWait: 5 * time.Second,
		MaxRetries:          10,
		RetryBaseBackoff:    time.Millisecond,
		SleepFn:             func(context.Context, time.Duration) error { return nil },
		FSOps: &FSOps{
			CreateExclusive: func(p string, data []byte) error {
				if injectedCalls.Add(1) <= 3 {
					return ErrSharingViolation
				}
				f, openErr := os.OpenFile(p, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
				if openErr != nil {
					return openErr
				}
				_, wErr := f.Write(data)
				_ = f.Close()
				return wErr
			},
		},
	})
	if err != nil {
		t.Fatalf("NewFileStore: %v", err)
	}

	res, err := realStore.Acquire(ctx, "sess-retry-ok", "node-1", 1000, 5000)
	if err != nil || !res.Acquired {
		t.Fatalf("expected acquire after transient sharing violations, got %+v err=%v", res, err)
	}
	if got := realStore.SharingViolationRetries(); got != 3 {
		t.Fatalf("expected SharingViolationRetries == 3, got %d", got)
	}

	// Case 2: persistent sharing violation exceeds bound and stops cleanly.
	fakeClock := time.Date(2026, 11, 20, 12, 0, 0, 0, time.UTC)
	boundedStore, err := NewFileStore(FileStoreConfig{
		Dir:                 filepath.Join(dir, "bounded"),
		SharingRetryMaxWait: 15 * time.Second,
		MaxRetries:          4,
		RetryBaseBackoff:    time.Millisecond,
		NowFn:               func() time.Time { return fakeClock },
		SleepFn: func(_ context.Context, d time.Duration) error {
			fakeClock = fakeClock.Add(d)
			return nil
		},
		FSOps: &FSOps{
			CreateExclusive: func(string, []byte) error {
				return ErrSharingViolation
			},
		},
	})
	if err != nil {
		t.Fatalf("NewFileStore bounded: %v", err)
	}
	_, err = boundedStore.Acquire(ctx, "sess-retry-fail", "node-1", 1000, 5000)
	if !errors.Is(err, ErrRetryBudgetExceeded) {
		t.Fatalf("expected ErrRetryBudgetExceeded, got %v", err)
	}
	if got := boundedStore.SharingViolationRetries(); got != 4 {
		t.Fatalf("expected SharingViolationRetries == 4 at budget cap, got %d", got)
	}
}
