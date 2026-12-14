package health

import (
	"encoding/json"
	"net/http"

	"dev.kpssos.realtimegame/internal/drain"
)

type healthPayload struct {
	Status   string `json:"status"`
	Draining bool   `json:"draining"`
}

// LiveHandler serves GET /health/live (200 OK while process is alive).
func LiveHandler() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		writeJSON(w, http.StatusOK, healthPayload{Status: "live", Draining: false})
	}
}

// ReadyHandler serves GET /health/ready (200 OK when ready, 503 when draining).
func ReadyHandler(ctrl *drain.Controller) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if ctrl != nil && !ctrl.IsReady() {
			writeJSON(w, http.StatusServiceUnavailable, healthPayload{Status: "draining", Draining: true})
			return
		}
		writeJSON(w, http.StatusOK, healthPayload{Status: "ready", Draining: false})
	}
}

func writeJSON(w http.ResponseWriter, status int, body healthPayload) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
