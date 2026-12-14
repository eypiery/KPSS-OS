package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

const (
	// AllowedServiceCaller is the sole service-auth caller identity permitted for realtime-game.
	AllowedServiceCaller = "realtime-game"

	// DefaultMaxMessageBytes matches W12-C's wire message ceiling (32768 UTF-8 bytes).
	DefaultMaxMessageBytes = 32768
)

// Config holds validated runtime configuration for services/realtime-game.
// Every environment variable uses the REALTIME_GAME_ prefix.
type Config struct {
	Addr               string
	NodeID             string
	JWKSPath           string
	JWTIssuer          string
	JWTAudience        string
	JWTClockSkew       time.Duration
	GameAPIURL         string
	ServiceAuthSecret  string
	ServiceCallerID    string
	PerNodeCap         int
	HandshakeDeadline  time.Duration
	GracePeriod        time.Duration
	LeaseTTL           time.Duration
	MaxMessageBytes    int
	CheckpointDir      string
	FinalizeJournalDir string
	FinalizeRetryCut   time.Duration
	DrainTimeout       time.Duration
	ShutdownTimeout    time.Duration
}

// Default returns baseline local configuration matching WAVE12_EXECUTION_BRIEF defaults.
func Default() Config {
	return Config{
		Addr:              "127.0.0.1:8080",
		NodeID:            "realtime-game-1",
		JWTAudience:       "authenticated",
		JWTClockSkew:      5 * time.Second,
		ServiceCallerID:   AllowedServiceCaller,
		PerNodeCap:        100,
		HandshakeDeadline: 5 * time.Second,
		GracePeriod:       30 * time.Second,
		LeaseTTL:          15 * time.Second,
		MaxMessageBytes:   DefaultMaxMessageBytes,
		FinalizeRetryCut:  60 * time.Second,
		DrainTimeout:      15 * time.Second,
		ShutdownTimeout:   5 * time.Second,
	}
}

// LoadFromOSEnv validates the process environment against forbidden DB variables
// and loads REALTIME_GAME_* configuration.
func LoadFromOSEnv() (Config, error) {
	return LoadFromEnv(os.LookupEnv, os.Environ())
}

// LoadFromEnv validates environ against forbidden variables and parses REALTIME_GAME_* settings.
func LoadFromEnv(lookup func(string) (string, bool), environ []string) (Config, error) {
	if lookup == nil {
		return Config{}, errors.New("config lookup function is required")
	}
	if err := RejectForbiddenEnv(environ); err != nil {
		return Config{}, err
	}

	cfg := Default()

	if v, ok := lookupNonEmpty(lookup, "REALTIME_GAME_ADDR"); ok {
		cfg.Addr = v
	}
	if v, ok := lookupNonEmpty(lookup, "REALTIME_GAME_NODE_ID"); ok {
		cfg.NodeID = v
	}
	if v, ok := lookupNonEmpty(lookup, "REALTIME_GAME_JWKS_PATH"); ok {
		cfg.JWKSPath = v
	}
	if v, ok := lookupNonEmpty(lookup, "REALTIME_GAME_JWT_ISSUER"); ok {
		cfg.JWTIssuer = v
	}
	if v, ok := lookupNonEmpty(lookup, "REALTIME_GAME_JWT_AUDIENCE"); ok {
		cfg.JWTAudience = v
	}
	if d, ok, err := lookupDurationMs(lookup, "REALTIME_GAME_JWT_CLOCK_SKEW_MS"); err != nil {
		return Config{}, err
	} else if ok {
		cfg.JWTClockSkew = d
	}
	if v, ok := lookupNonEmpty(lookup, "REALTIME_GAME_GAME_API_URL"); ok {
		cfg.GameAPIURL = strings.TrimRight(v, "/")
	}
	if v, ok := lookupNonEmpty(lookup, "REALTIME_GAME_SERVICE_AUTH_SECRET"); ok {
		cfg.ServiceAuthSecret = v
	}
	if v, ok := lookupNonEmpty(lookup, "REALTIME_GAME_SERVICE_CALLER"); ok {
		cfg.ServiceCallerID = v
	}
	if n, ok, err := lookupInt(lookup, "REALTIME_GAME_PER_NODE_CAP"); err != nil {
		return Config{}, err
	} else if ok {
		cfg.PerNodeCap = n
	}
	if d, ok, err := lookupDurationMs(lookup, "REALTIME_GAME_HANDSHAKE_DEADLINE_MS"); err != nil {
		return Config{}, err
	} else if ok {
		cfg.HandshakeDeadline = d
	}
	if d, ok, err := lookupDurationMs(lookup, "REALTIME_GAME_GRACE_PERIOD_MS"); err != nil {
		return Config{}, err
	} else if ok {
		cfg.GracePeriod = d
	}
	if d, ok, err := lookupDurationMs(lookup, "REALTIME_GAME_LEASE_TTL_MS"); err != nil {
		return Config{}, err
	} else if ok {
		cfg.LeaseTTL = d
	}
	if n, ok, err := lookupInt(lookup, "REALTIME_GAME_MAX_MESSAGE_BYTES"); err != nil {
		return Config{}, err
	} else if ok {
		cfg.MaxMessageBytes = n
	}
	if v, ok := lookupNonEmpty(lookup, "REALTIME_GAME_CHECKPOINT_DIR"); ok {
		cfg.CheckpointDir = v
	}
	if v, ok := lookupNonEmpty(lookup, "REALTIME_GAME_FINALIZE_JOURNAL_DIR"); ok {
		cfg.FinalizeJournalDir = v
	}
	if d, ok, err := lookupDurationMs(lookup, "REALTIME_GAME_FINALIZE_RETRY_CUTOFF_MS"); err != nil {
		return Config{}, err
	} else if ok {
		cfg.FinalizeRetryCut = d
	}
	if d, ok, err := lookupDurationMs(lookup, "REALTIME_GAME_DRAIN_TIMEOUT_MS"); err != nil {
		return Config{}, err
	} else if ok {
		cfg.DrainTimeout = d
	}
	if d, ok, err := lookupDurationMs(lookup, "REALTIME_GAME_SHUTDOWN_TIMEOUT_MS"); err != nil {
		return Config{}, err
	} else if ok {
		cfg.ShutdownTimeout = d
	}

	if err := cfg.Validate(); err != nil {
		return Config{}, err
	}
	return cfg, nil
}

// Validate verifies structural bounds on Config.
func (c Config) Validate() error {
	if strings.TrimSpace(c.Addr) == "" {
		return errors.New("REALTIME_GAME_ADDR must not be empty")
	}
	if strings.TrimSpace(c.NodeID) == "" {
		return errors.New("REALTIME_GAME_NODE_ID must not be empty")
	}
	if c.ServiceCallerID != AllowedServiceCaller {
		return fmt.Errorf("REALTIME_GAME_SERVICE_CALLER must equal %q, got %q", AllowedServiceCaller, c.ServiceCallerID)
	}
	if c.PerNodeCap < 1 {
		return fmt.Errorf("REALTIME_GAME_PER_NODE_CAP must be >= 1, got %d", c.PerNodeCap)
	}
	if c.HandshakeDeadline <= 0 {
		return fmt.Errorf("REALTIME_GAME_HANDSHAKE_DEADLINE_MS must be > 0, got %s", c.HandshakeDeadline)
	}
	if c.GracePeriod <= 0 {
		return fmt.Errorf("REALTIME_GAME_GRACE_PERIOD_MS must be > 0, got %s", c.GracePeriod)
	}
	if c.LeaseTTL <= 0 {
		return fmt.Errorf("REALTIME_GAME_LEASE_TTL_MS must be > 0, got %s", c.LeaseTTL)
	}
	if c.MaxMessageBytes <= 0 || c.MaxMessageBytes > DefaultMaxMessageBytes {
		return fmt.Errorf("REALTIME_GAME_MAX_MESSAGE_BYTES must be in [1, %d], got %d", DefaultMaxMessageBytes, c.MaxMessageBytes)
	}
	if c.JWTClockSkew < 0 {
		return fmt.Errorf("REALTIME_GAME_JWT_CLOCK_SKEW_MS must be >= 0, got %s", c.JWTClockSkew)
	}
	return nil
}

func lookupNonEmpty(lookup func(string) (string, bool), key string) (string, bool) {
	v, ok := lookup(key)
	if !ok {
		return "", false
	}
	trimmed := strings.TrimSpace(v)
	if trimmed == "" {
		return "", false
	}
	return trimmed, true
}

func lookupInt(lookup func(string) (string, bool), key string) (int, bool, error) {
	v, ok := lookupNonEmpty(lookup, key)
	if !ok {
		return 0, false, nil
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return 0, false, fmt.Errorf("invalid integer for %s: %w", key, err)
	}
	return n, true, nil
}

func lookupDurationMs(lookup func(string) (string, bool), key string) (time.Duration, bool, error) {
	n, ok, err := lookupInt(lookup, key)
	if err != nil || !ok {
		return 0, ok, err
	}
	return time.Duration(n) * time.Millisecond, true, nil
}
