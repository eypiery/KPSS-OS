package caps

import (
	"sync"
	"testing"
)

func TestLimiterRefusesCapPlusOneAndReleases(t *testing.T) {
	const limit = 3
	lim, err := NewLimiter(limit)
	if err != nil {
		t.Fatalf("NewLimiter: %v", err)
	}

	for i := 0; i < limit; i++ {
		if !lim.TryAcquire() {
			t.Fatalf("expected slot %d to succeed", i+1)
		}
	}
	if !lim.AtCapacity() || lim.Occupied() != limit {
		t.Fatalf("expected occupied=%d at capacity, got %d", limit, lim.Occupied())
	}
	if lim.TryAcquire() {
		t.Fatal("expected cap+1 acquisition to be refused")
	}

	lim.Release()
	if lim.Occupied() != limit-1 {
		t.Fatalf("expected occupied=%d after release, got %d", limit-1, lim.Occupied())
	}
	if !lim.TryAcquire() {
		t.Fatal("expected acquisition to succeed after release")
	}
}

func TestLimiterConcurrentSafety(t *testing.T) {
	lim, err := NewLimiter(10)
	if err != nil {
		t.Fatalf("NewLimiter: %v", err)
	}
	var wg sync.WaitGroup
	var mu sync.Mutex
	admitted := 0

	for i := 0; i < 32; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if lim.TryAcquire() {
				mu.Lock()
				admitted++
				mu.Unlock()
			}
		}()
	}
	wg.Wait()

	if admitted != 10 {
		t.Fatalf("expected exactly 10 admissions, got %d", admitted)
	}
}
