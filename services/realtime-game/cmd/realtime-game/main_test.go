package main

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"dev.kpssos.realtimegame/internal/drain"
	"dev.kpssos.realtimegame/internal/session"
)

func TestDrainHandlerLoopbackAndMethodGuards(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	registry := &lazySessionRegistry{}
	ctrl := drain.NewController(registry)
	adapter, err := session.NewTransportAdapter(context.Background(), session.ManagerConfig{
		Model: session.DefaultModelConfig(),
	}, ctrl, nil)
	if err != nil {
		t.Fatalf("NewTransportAdapter: %v", err)
	}
	registry.set(adapter)
	ctrl.SetOnDrain(func() {
		adapter.Manager().BeginDrain()
	})

	h := drainHandler(ctrl, logger)

	getReq := httptest.NewRequest(http.MethodGet, "/internal/drain", nil)
	getReq.RemoteAddr = "127.0.0.1:12345"
	getRec := httptest.NewRecorder()
	h(getRec, getReq)
	if getRec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("expected 405 for GET, got %d", getRec.Code)
	}

	extReq := httptest.NewRequest(http.MethodPost, "/internal/drain", nil)
	extReq.RemoteAddr = "203.0.113.10:12345"
	extRec := httptest.NewRecorder()
	h(extRec, extReq)
	if extRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-loopback remote, got %d", extRec.Code)
	}
	if ctrl.IsDraining() {
		t.Fatal("expected controller not to drain on rejected non-loopback request")
	}

	okReq := httptest.NewRequest(http.MethodPost, "/internal/drain", nil)
	okReq.RemoteAddr = "127.0.0.1:54321"
	okRec := httptest.NewRecorder()
	h(okRec, okReq)
	if okRec.Code != http.StatusAccepted {
		t.Fatalf("expected 202 for loopback POST, got %d", okRec.Code)
	}
	if !ctrl.IsDraining() {
		t.Fatal("expected controller to be draining after POST /internal/drain")
	}
	if !adapter.Manager().IsDraining() {
		t.Fatal("expected session.Manager to be draining after POST /internal/drain")
	}
}

func TestIsLoopbackRemoteAndLazySessionRegistry(t *testing.T) {
	if !isLoopbackRemote("127.0.0.1:8080") || !isLoopbackRemote("[::1]:8080") || !isLoopbackRemote("127.0.0.1") {
		t.Fatal("expected IPv4/IPv6 loopback addresses to return true")
	}
	if isLoopbackRemote("10.0.0.5:8080") || isLoopbackRemote("invalid-host") {
		t.Fatal("expected non-loopback/invalid addresses to return false")
	}

	var reg lazySessionRegistry
	if got := reg.ActiveSessions(); got != 0 {
		t.Fatalf("expected 0 active sessions before set, got %d", got)
	}
	reg.set(staticRegistry(7))
	if got := reg.ActiveSessions(); got != 7 {
		t.Fatalf("expected 7 active sessions after set, got %d", got)
	}
}

type staticRegistry int

func (s staticRegistry) ActiveSessions() int { return int(s) }
