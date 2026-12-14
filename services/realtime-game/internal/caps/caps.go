package caps

import (
	"fmt"
	"sync"
)

// Limiter enforces the per-node active session admission cap (W12-S caps.ts parity).
type Limiter struct {
	mu       sync.Mutex
	cap      int
	occupied int
}

// NewLimiter constructs a capacity limiter with perNodeCap >= 1.
func NewLimiter(perNodeCap int) (*Limiter, error) {
	if perNodeCap < 1 {
		return nil, fmt.Errorf("per-node cap must be >= 1, got %d", perNodeCap)
	}
	return &Limiter{cap: perNodeCap}, nil
}

// TryAcquire reserves one admission slot if occupied < cap.
func (l *Limiter) TryAcquire() bool {
	if l == nil {
		return true
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.occupied >= l.cap {
		return false
	}
	l.occupied++
	return true
}

// Release frees a previously acquired admission slot.
func (l *Limiter) Release() {
	if l == nil {
		return
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.occupied > 0 {
		l.occupied--
	}
}

// Occupied returns the current number of occupied slots.
func (l *Limiter) Occupied() int {
	if l == nil {
		return 0
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.occupied
}

// Cap returns the configured per-node capacity ceiling.
func (l *Limiter) Cap() int {
	if l == nil {
		return 0
	}
	return l.cap
}

// AtCapacity reports whether no additional slot can be admitted.
func (l *Limiter) AtCapacity() bool {
	if l == nil {
		return false
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.occupied >= l.cap
}
