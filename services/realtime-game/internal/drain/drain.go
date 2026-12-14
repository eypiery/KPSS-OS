package drain

import (
	"context"
	"os"
	"sync"
	"time"
)

// SessionRegistry reports live sessions that must finish or checkpoint before drain completes.
type SessionRegistry interface {
	ActiveSessions() int
}

// Controller coordinates graceful node draining and admission gating.
type Controller struct {
	mu          sync.Mutex
	draining    bool
	drainingCh  chan struct{}
	notifyCh    chan struct{}
	registry    SessionRegistry
	onDrainHook func()
}

// NewController constructs a drain controller backed by an optional SessionRegistry.
func NewController(registry SessionRegistry) *Controller {
	return &Controller{
		drainingCh: make(chan struct{}),
		notifyCh:   make(chan struct{}, 1),
		registry:   registry,
	}
}

// SetOnDrain registers an optional callback invoked once when Begin transitions to draining.
func (c *Controller) SetOnDrain(fn func()) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.onDrainHook = fn
}

// Begin transitions the node into draining state (idempotent).
// Returns true on the first call that initiates draining.
func (c *Controller) Begin() bool {
	c.mu.Lock()
	if c.draining {
		c.mu.Unlock()
		return false
	}
	c.draining = true
	hook := c.onDrainHook
	close(c.drainingCh)
	c.mu.Unlock()

	if hook != nil {
		hook()
	}
	c.Notify()
	return true
}

// IsDraining reports whether draining has started.
func (c *Controller) IsDraining() bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.draining
}

// IsReady reports whether the node is ready to accept new sessions.
func (c *Controller) IsReady() bool {
	return !c.IsDraining()
}

// TryAdmit returns true only if the node is not draining.
func (c *Controller) TryAdmit() bool {
	return c.IsReady()
}

// Draining returns a channel that is closed when Begin is called.
func (c *Controller) Draining() <-chan struct{} {
	return c.drainingCh
}

// Notify wakes any Wait call to re-check ActiveSessions().
func (c *Controller) Notify() {
	select {
	case c.notifyCh <- struct{}{}:
	default:
	}
}

// Wait blocks until ActiveSessions() drops to 0 (sessions finished or checkpointed)
// or ctx is cancelled.
func (c *Controller) Wait(ctx context.Context) error {
	if c.activeCount() == 0 {
		return nil
	}
	ticker := time.NewTicker(5 * time.Millisecond)
	defer ticker.Stop()

	for {
		if c.activeCount() == 0 {
			return nil
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-c.notifyCh:
		case <-ticker.C:
		}
	}
}

func (c *Controller) activeCount() int {
	c.mu.Lock()
	reg := c.registry
	c.mu.Unlock()
	if reg == nil {
		return 0
	}
	return reg.ActiveSessions()
}

// BindSignal listens on an injected os.Signal channel (D-W12-21) and calls ctrl.Begin()
// on the first received signal. The returned channel closes once Begin has run or ctx cancels.
func BindSignal(ctx context.Context, sigCh <-chan os.Signal, ctrl *Controller) <-chan struct{} {
	done := make(chan struct{})
	go func() {
		defer close(done)
		select {
		case <-ctx.Done():
			return
		case _, ok := <-sigCh:
			if !ok {
				return
			}
			ctrl.Begin()
		}
	}()
	return done
}
