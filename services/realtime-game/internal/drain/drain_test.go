package drain

import (
	"context"
	"os"
	"sync/atomic"
	"testing"
	"time"
)

type fakeRegistry struct {
	active atomic.Int32
}

func (f *fakeRegistry) ActiveSessions() int {
	return int(f.active.Load())
}

func TestDrainBeginAndWaitForSessions(t *testing.T) {
	reg := &fakeRegistry{}
	reg.active.Store(2)

	ctrl := NewController(reg)
	if !ctrl.IsReady() || !ctrl.TryAdmit() || ctrl.IsDraining() {
		t.Fatal("expected controller to start ready and admitting")
	}

	if !ctrl.Begin() {
		t.Fatal("expected first Begin() to return true")
	}
	if ctrl.Begin() {
		t.Fatal("expected second Begin() to be idempotent and return false")
	}
	if ctrl.IsReady() || ctrl.TryAdmit() || !ctrl.IsDraining() {
		t.Fatal("expected ready=false and admissions blocked while draining")
	}

	waitErrCh := make(chan error, 1)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	go func() {
		waitErrCh <- ctrl.Wait(ctx)
	}()

	// Verify Wait does not return while sessions are still active.
	select {
	case err := <-waitErrCh:
		t.Fatalf("Wait returned early with active sessions=2: %v", err)
	case <-time.After(25 * time.Millisecond):
	}

	// Simulate one session finishing and the last session checkpointing/detaching.
	reg.active.Store(1)
	ctrl.Notify()
	select {
	case err := <-waitErrCh:
		t.Fatalf("Wait returned early with active sessions=1: %v", err)
	case <-time.After(15 * time.Millisecond):
	}

	reg.active.Store(0)
	ctrl.Notify()
	select {
	case err := <-waitErrCh:
		if err != nil {
			t.Fatalf("Wait returned unexpected error: %v", err)
		}
	case <-time.After(time.Second):
		t.Fatal("Wait did not return after all sessions drained")
	}
}

func TestBindSignalTriggersDrainViaInjectedChannel(t *testing.T) {
	reg := &fakeRegistry{}
	ctrl := NewController(reg)
	sigCh := make(chan os.Signal, 1)

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	triggered := BindSignal(ctx, sigCh, ctrl)
	if ctrl.IsDraining() {
		t.Fatal("should not be draining before signal")
	}

	sigCh <- os.Interrupt

	select {
	case <-triggered:
	case <-time.After(time.Second):
		t.Fatal("BindSignal did not trigger drain in time")
	}

	if !ctrl.IsDraining() || ctrl.IsReady() {
		t.Fatal("expected controller to be draining after injected signal")
	}
}
