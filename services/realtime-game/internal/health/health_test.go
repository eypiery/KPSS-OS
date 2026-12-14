package health

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"dev.kpssos.realtimegame/internal/drain"
)

func TestHealthLiveAndReadyLifecycle(t *testing.T) {
	ctrl := drain.NewController(nil)
	live := LiveHandler()
	ready := ReadyHandler(ctrl)

	reqLive := httptest.NewRequest(http.MethodGet, "/health/live", nil)
	recLive := httptest.NewRecorder()
	live(recLive, reqLive)
	if recLive.Code != http.StatusOK {
		t.Fatalf("expected /health/live 200, got %d", recLive.Code)
	}

	reqReady := httptest.NewRequest(http.MethodGet, "/health/ready", nil)
	recReady := httptest.NewRecorder()
	ready(recReady, reqReady)
	if recReady.Code != http.StatusOK {
		t.Fatalf("expected /health/ready 200 before drain, got %d", recReady.Code)
	}
	var p1 healthPayload
	if err := json.Unmarshal(recReady.Body.Bytes(), &p1); err != nil || p1.Status != "ready" || p1.Draining {
		t.Fatalf("unexpected ready payload: %+v (err=%v)", p1, err)
	}

	ctrl.Begin()

	recReadyDrain := httptest.NewRecorder()
	ready(recReadyDrain, httptest.NewRequest(http.MethodGet, "/health/ready", nil))
	if recReadyDrain.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected /health/ready 503 while draining, got %d", recReadyDrain.Code)
	}
	var p2 healthPayload
	if err := json.Unmarshal(recReadyDrain.Body.Bytes(), &p2); err != nil || p2.Status != "draining" || !p2.Draining {
		t.Fatalf("unexpected draining payload: %+v (err=%v)", p2, err)
	}

	// /health/live stays 200 during drain.
	recLiveDrain := httptest.NewRecorder()
	live(recLiveDrain, httptest.NewRequest(http.MethodGet, "/health/live", nil))
	if recLiveDrain.Code != http.StatusOK {
		t.Fatalf("expected /health/live 200 during drain, got %d", recLiveDrain.Code)
	}
}
