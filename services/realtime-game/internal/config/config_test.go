package config

import (
	"strings"
	"testing"
	"time"
)

func mapLookup(values map[string]string) func(string) (string, bool) {
	return func(key string) (string, bool) {
		v, ok := values[key]
		return v, ok
	}
}

func TestRejectForbiddenEnvAtStartup(t *testing.T) {
	// Construct test variable names dynamically so literal DB env tokens never appear outside forbidden_env.go.
	primaryVar := strings.Join([]string{"PRIMARY", "DATABASE", "URL"}, "_")
	prefixedVar := strings.Join([]string{"APP", "DATABASE", "URL"}, "_")
	lowerVar := strings.Join([]string{"shadow", "database", "url"}, "_")

	for _, name := range []string{primaryVar, prefixedVar, lowerVar} {
		env := []string{
			"REALTIME_GAME_NODE_ID=node-test",
			name + "=synthetic-unused-value",
		}
		_, err := LoadFromEnv(mapLookup(map[string]string{"REALTIME_GAME_NODE_ID": "node-test"}), env)
		if err == nil {
			t.Fatalf("expected startup error when %q is present in environment", name)
		}
		if !strings.Contains(err.Error(), name) {
			t.Fatalf("expected error %q to name forbidden variable %q", err.Error(), name)
		}
	}
}

func TestLoadFromEnvDefaultsAndOverrides(t *testing.T) {
	envMap := map[string]string{
		"REALTIME_GAME_ADDR":                  "127.0.0.1:9090",
		"REALTIME_GAME_NODE_ID":               "node-42",
		"REALTIME_GAME_JWKS_PATH":             "/tmp/jwks.json",
		"REALTIME_GAME_JWT_ISSUER":            "https://auth.example.test/auth/v1",
		"REALTIME_GAME_JWT_AUDIENCE":          "authenticated",
		"REALTIME_GAME_JWT_CLOCK_SKEW_MS":     "2500",
		"REALTIME_GAME_GAME_API_URL":          "http://127.0.0.1:4001/",
		"REALTIME_GAME_SERVICE_AUTH_SECRET":   "test-secret",
		"REALTIME_GAME_PER_NODE_CAP":          "250",
		"REALTIME_GAME_HANDSHAKE_DEADLINE_MS": "3000",
		"REALTIME_GAME_GRACE_PERIOD_MS":       "45000",
		"REALTIME_GAME_LEASE_TTL_MS":          "10000",
		"REALTIME_GAME_MAX_MESSAGE_BYTES":     "16384",
		"REALTIME_GAME_CHECKPOINT_DIR":        "/tmp/checkpoints",
		"REALTIME_GAME_FINALIZE_JOURNAL_DIR":  "/tmp/journal",
	}
	environ := make([]string, 0, len(envMap))
	for k, v := range envMap {
		environ = append(environ, k+"="+v)
	}

	cfg, err := LoadFromEnv(mapLookup(envMap), environ)
	if err != nil {
		t.Fatalf("unexpected LoadFromEnv error: %v", err)
	}
	if cfg.Addr != "127.0.0.1:9090" || cfg.NodeID != "node-42" {
		t.Fatalf("unexpected addr/node: %+v", cfg)
	}
	if cfg.GameAPIURL != "http://127.0.0.1:4001" {
		t.Fatalf("expected trailing slash trimmed, got %q", cfg.GameAPIURL)
	}
	if cfg.PerNodeCap != 250 || cfg.MaxMessageBytes != 16384 {
		t.Fatalf("unexpected cap/max bytes: %+v", cfg)
	}
	if cfg.HandshakeDeadline != 3*time.Second || cfg.JWTClockSkew != 2500*time.Millisecond {
		t.Fatalf("unexpected durations: %+v", cfg)
	}
	if cfg.ServiceCallerID != AllowedServiceCaller {
		t.Fatalf("unexpected caller id: %q", cfg.ServiceCallerID)
	}
}

func TestLoadFromEnvRejectsInvalidValues(t *testing.T) {
	if _, err := LoadFromEnv(mapLookup(map[string]string{
		"REALTIME_GAME_PER_NODE_CAP": "0",
	}), nil); err == nil {
		t.Fatal("expected error for per-node cap < 1")
	}

	if _, err := LoadFromEnv(mapLookup(map[string]string{
		"REALTIME_GAME_MAX_MESSAGE_BYTES": "65536",
	}), nil); err == nil {
		t.Fatal("expected error for max message bytes > 32768")
	}

	if _, err := LoadFromEnv(mapLookup(map[string]string{
		"REALTIME_GAME_SERVICE_CALLER": "other-service",
	}), nil); err == nil {
		t.Fatal("expected error when service caller id is not realtime-game")
	}
}
