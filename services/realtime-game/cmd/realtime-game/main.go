package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"sync"
	"syscall"
	"time"

	"dev.kpssos.realtimegame/internal/auth"
	"dev.kpssos.realtimegame/internal/checkpoint"
	"dev.kpssos.realtimegame/internal/client"
	"dev.kpssos.realtimegame/internal/config"
	"dev.kpssos.realtimegame/internal/drain"
	"dev.kpssos.realtimegame/internal/health"
	"dev.kpssos.realtimegame/internal/journal"
	"dev.kpssos.realtimegame/internal/lease"
	"dev.kpssos.realtimegame/internal/session"
	"dev.kpssos.realtimegame/internal/telemetry"
	"dev.kpssos.realtimegame/internal/transport"
)

// sessionTickInterval drives handshake, grace, and session-expiry timers inside session.Manager.
const sessionTickInterval = 100 * time.Millisecond

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(context.Background(), logger); err != nil {
		logger.Error("realtime-game exited with error", slog.String("error", err.Error()))
		os.Exit(1)
	}
}

func run(parent context.Context, logger *slog.Logger) error {
	cfg, err := config.LoadFromOSEnv()
	if err != nil {
		return fmt.Errorf("startup config rejected: %w", err)
	}
	if cfg.GameAPIURL == "" {
		return errors.New("startup config rejected: REALTIME_GAME_GAME_API_URL is required")
	}
	if cfg.ServiceAuthSecret == "" {
		return errors.New("startup config rejected: REALTIME_GAME_SERVICE_AUTH_SECRET is required")
	}

	ctx, cancel := context.WithCancel(parent)
	defer cancel()

	ks, err := auth.LoadJWKSFromFile(cfg.JWKSPath)
	if err != nil {
		return fmt.Errorf("load JWKS: %w", err)
	}
	verifier, err := auth.NewVerifier(auth.VerifierConfig{
		KeySet:           ks,
		ExpectedIssuer:   cfg.JWTIssuer,
		ExpectedAudience: cfg.JWTAudience,
		ClockSkew:        cfg.JWTClockSkew,
	})
	if err != nil {
		return fmt.Errorf("init auth verifier: %w", err)
	}

	rec := telemetry.NewRecorder(cfg.NodeID, nil, logger)

	var cpStore checkpoint.Store = checkpoint.NewMemoryStore()
	if cfg.CheckpointDir != "" {
		fsStore, err := checkpoint.NewFileStore(cfg.CheckpointDir)
		if err != nil {
			return fmt.Errorf("init checkpoint store: %w", err)
		}
		cpStore = fsStore
	}

	leaseDir := filepath.Join(os.TempDir(), "kpss-realtime-game-leases")
	if cfg.CheckpointDir != "" {
		leaseDir = filepath.Join(cfg.CheckpointDir, "leases")
	}
	leaseStore, err := lease.NewFileStore(lease.FileStoreConfig{Dir: leaseDir})
	if err != nil {
		return fmt.Errorf("init lease store: %w", err)
	}

	j, err := journal.Open(journal.Config{
		Dir:              cfg.FinalizeJournalDir,
		MaxRetryDuration: cfg.FinalizeRetryCut,
	})
	if err != nil {
		return fmt.Errorf("init finalize journal: %w", err)
	}
	defer func() {
		if cerr := j.Close(); cerr != nil {
			logger.Error("finalize journal close failed", slog.String("error", cerr.Error()))
		}
	}()

	reserveClient, err := client.NewReserveClient(client.ReserveClientConfig{
		BaseURL:    cfg.GameAPIURL,
		CallerID:   cfg.ServiceCallerID,
		Credential: cfg.ServiceAuthSecret,
	})
	if err != nil {
		return fmt.Errorf("init reserve client: %w", err)
	}
	finalizeClient, err := client.NewFinalizeClient(client.FinalizeClientConfig{
		BaseURL:    cfg.GameAPIURL,
		CallerID:   cfg.ServiceCallerID,
		Credential: cfg.ServiceAuthSecret,
		Journal:    j,
	})
	if err != nil {
		return fmt.Errorf("init finalize client: %w", err)
	}

	// The drain controller is created before the adapter; the registry resolves lazily
	// so ctrl.Wait observes the live session count once the adapter exists.
	registry := &lazySessionRegistry{}
	ctrl := drain.NewController(registry)

	// Per-node admission cap (W12-S caps.ts parity) is enforced inside the session model via PerNodeCap.
	sessionAdapter, err := session.NewTransportAdapter(ctx, session.ManagerConfig{
		Model: session.ModelConfig{
			NodeID:              cfg.NodeID,
			PerNodeCap:          cfg.PerNodeCap,
			HandshakeDeadlineMs: cfg.HandshakeDeadline.Milliseconds(),
			GracePeriodMs:       cfg.GracePeriod.Milliseconds(),
			LeaseTtlMs:          cfg.LeaseTTL.Milliseconds(),
			MaxAnswers:          session.MaxEvidenceAnswers,
		},
		Checkpoints: cpStore,
		Leases:      leaseStore,
		Journal:     j,
		Reserve:     reserveClient,
		Finalize:    finalizeClient,
	}, ctrl, rec)
	if err != nil {
		return fmt.Errorf("init session transport adapter: %w", err)
	}
	registry.set(sessionAdapter)
	ctrl.SetOnDrain(func() {
		sessionAdapter.Manager().BeginDrain()
	})

	var bg sync.WaitGroup
	bg.Add(2)
	go func() {
		defer bg.Done()
		recoverPendingFinalizes(ctx, logger, finalizeClient)
	}()
	go func() {
		defer bg.Done()
		runSessionTicker(ctx, logger, sessionAdapter, rec)
	}()

	wsHandler, err := transport.NewHandler(transport.ServerConfig{
		Verifier:          verifier,
		Session:           sessionAdapter,
		Drain:             ctrl,
		Telemetry:         rec,
		HandshakeDeadline: cfg.HandshakeDeadline,
		MaxMessageBytes:   cfg.MaxMessageBytes,
	})
	if err != nil {
		cancel()
		bg.Wait()
		return fmt.Errorf("init transport handler: %w", err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/health/live", health.LiveHandler())
	mux.HandleFunc("/health/ready", health.ReadyHandler(ctrl))
	mux.HandleFunc("/internal/drain", drainHandler(ctrl, logger))
	mux.Handle("/ws", wsHandler)

	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}

	sigCh := make(chan os.Signal, 2)
	signal.Notify(sigCh, os.Interrupt, syscall.SIGTERM)
	defer signal.Stop(sigCh)

	drainTriggered := drain.BindSignal(ctx, sigCh, ctrl)

	errCh := make(chan error, 1)
	go func() {
		logger.Info("realtime-game listening",
			slog.String("addr", cfg.Addr),
			slog.String("node_id", cfg.NodeID),
			slog.Int("per_node_cap", cfg.PerNodeCap),
		)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err, ok := <-errCh:
		cancel()
		bg.Wait()
		if ok {
			return err
		}
		return nil
	case <-drainTriggered:
	case <-ctx.Done():
		ctrl.Begin()
	}

	drainCtx, cancelDrain := context.WithTimeout(context.Background(), cfg.DrainTimeout)
	if err := ctrl.Wait(drainCtx); err != nil {
		logger.Warn("drain timeout elapsed with active sessions",
			slog.Int("active_sessions", sessionAdapter.ActiveSessions()),
		)
	}
	cancelDrain()

	shutCtx, cancelShut := context.WithTimeout(context.Background(), cfg.ShutdownTimeout)
	defer cancelShut()
	shutErr := srv.Shutdown(shutCtx)

	cancel()
	bg.Wait()
	return shutErr
}

// lazySessionRegistry lets drain.Controller be constructed before session.TransportAdapter.
type lazySessionRegistry struct {
	mu  sync.RWMutex
	reg drain.SessionRegistry
}

func (l *lazySessionRegistry) set(reg drain.SessionRegistry) {
	l.mu.Lock()
	l.reg = reg
	l.mu.Unlock()
}

// ActiveSessions implements drain.SessionRegistry.
func (l *lazySessionRegistry) ActiveSessions() int {
	l.mu.RLock()
	reg := l.reg
	l.mu.RUnlock()
	if reg == nil {
		return 0
	}
	return reg.ActiveSessions()
}

// runSessionTicker advances session timers and publishes the active-session gauge until ctx is cancelled.
func runSessionTicker(ctx context.Context, logger *slog.Logger, adapter *session.TransportAdapter, rec *telemetry.Recorder) {
	ticker := time.NewTicker(sessionTickInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := adapter.Tick(ctx); err != nil && ctx.Err() == nil {
				logger.Error("session tick failed", slog.String("error", err.Error()))
			}
			rec.SetActiveSessions(adapter.ActiveSessions())
		}
	}
}

// recoverPendingFinalizes replays byte-identical pending finalize bodies left in the durable journal by a prior process.
func recoverPendingFinalizes(ctx context.Context, logger *slog.Logger, fc *client.FinalizeClient) {
	pending := len(fc.Journal().Pending())
	if pending == 0 {
		return
	}
	logger.Info("replaying pending finalize journal entries", slog.Int("pending", pending))
	results, err := fc.RecoverAndFlush(ctx)
	if err != nil && ctx.Err() == nil {
		logger.Error("finalize journal recovery failed",
			slog.Int("replayed", len(results)),
			slog.String("error", err.Error()),
		)
		return
	}
	logger.Info("finalize journal recovery finished", slog.Int("replayed", len(results)))
}

// drainHandler exposes a loopback-only POST hook that begins graceful drain (D-W12-21 local load drain scenario).
func drainHandler(ctrl *drain.Controller, logger *slog.Logger) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if !isLoopbackRemote(r.RemoteAddr) {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		if ctrl.Begin() {
			logger.Info("drain initiated via internal control hook")
		}
		w.WriteHeader(http.StatusAccepted)
	}
}

func isLoopbackRemote(remoteAddr string) bool {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		host = remoteAddr
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}
