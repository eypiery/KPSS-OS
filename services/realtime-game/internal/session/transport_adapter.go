package session

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"sync"

	"dev.kpssos.realtimegame/internal/auth"
	"dev.kpssos.realtimegame/internal/client"
	"dev.kpssos.realtimegame/internal/drain"
	"dev.kpssos.realtimegame/internal/protocol"
	"dev.kpssos.realtimegame/internal/telemetry"
	"dev.kpssos.realtimegame/internal/transport"
)

// Compile-time interface assertions against W12-GA1/GA2 boundaries.
var (
	_ transport.SessionPort = (*TransportAdapter)(nil)
	_ drain.SessionRegistry = (*TransportAdapter)(nil)
)

// TransportAdapter bridges transport.SessionPort (GA2) and drain.SessionRegistry (GA1)
// onto session.Manager (GB/GC).
type TransportAdapter struct {
	manager   *Manager
	drainCtrl *drain.Controller
	telemetry *telemetry.Recorder

	tokensMu sync.RWMutex
	tokens   map[string]string // rawToken -> verified sub from auth.Verifier

	sinksMu sync.RWMutex
	sinks   map[string]transport.OutboundSink
}

// NewTransportAdapter creates a SessionPort adapter backed by Manager.
// Note: cfg.VerifyToken on Manager is automatically wrapped so JWTs already verified by
// transport/auth.Verifier resolve to their verified `claims.Sub`.
func NewTransportAdapter(ctx context.Context, cfg ManagerConfig, drainCtrl *drain.Controller, rec *telemetry.Recorder) (*TransportAdapter, error) {
	adapter := &TransportAdapter{
		drainCtrl: drainCtrl,
		telemetry: rec,
		tokens:    make(map[string]string),
		sinks:     make(map[string]transport.OutboundSink),
	}

	userVerifier := cfg.VerifyToken
	cfg.VerifyToken = func(token string, nowMs int64) TokenVerifyResult {
		adapter.tokensMu.RLock()
		sub, ok := adapter.tokens[token]
		adapter.tokensMu.RUnlock()
		if ok && sub != "" {
			return TokenVerifyResult{OK: true, Sub: sub}
		}
		if userVerifier != nil {
			return userVerifier(token, nowMs)
		}
		return DefaultTokenVerifier(token, nowMs)
	}

	if cfg.Reserve != nil {
		cfg.Reserve = uniqueReservePort{inner: cfg.Reserve}
	}

	mgr, err := NewManager(ctx, cfg)
	if err != nil {
		return nil, err
	}
	adapter.manager = mgr
	return adapter, nil
}

// Manager returns the underlying session.Manager.
func (a *TransportAdapter) Manager() *Manager {
	return a.manager
}

// ActiveSessions implements drain.SessionRegistry.
func (a *TransportAdapter) ActiveSessions() int {
	return a.manager.ActiveSessionCount()
}

// Tick advances handshake, grace, and session expiry timers, delivering any resulting frames to connected sinks.
func (a *TransportAdapter) Tick(ctx context.Context) error {
	outs, err := a.manager.Tick(ctx)
	a.dispatchOutputs(outs)
	if a.drainCtrl != nil {
		a.drainCtrl.Notify()
	}
	return err
}

func (a *TransportAdapter) registerToken(rawToken, sub string) {
	a.tokensMu.Lock()
	a.tokens[rawToken] = sub
	a.tokensMu.Unlock()
}

func (a *TransportAdapter) registerSink(connID string, sink transport.OutboundSink) {
	a.sinksMu.Lock()
	a.sinks[connID] = sink
	a.sinksMu.Unlock()
}

func (a *TransportAdapter) removeSink(connID string) {
	a.sinksMu.Lock()
	delete(a.sinks, connID)
	a.sinksMu.Unlock()
}

func (a *TransportAdapter) dispatchOutputs(outs []ModelOutput) {
	for _, out := range outs {
		a.sinksMu.RLock()
		sink := a.sinks[out.ConnectionID]
		a.sinksMu.RUnlock()
		if sink == nil {
			continue
		}
		switch out.Kind {
		case "message":
			if out.Message != nil {
				if a.telemetry != nil && out.Message.Type == "terminated" {
					switch out.Message.Outcome {
					case "overloaded":
						a.telemetry.IncOverloadedRejection()
					case "finished":
						a.telemetry.IncSessionCompletion()
					case "safe-terminated":
						a.telemetry.IncSafeTermination()
					}
				}
				_ = sink.Send(out.Message)
			}
		case "close":
			_ = sink.Close(out.Reason)
			a.removeSink(out.ConnectionID)
		}
	}
}

// uniqueReservePort assigns a fresh UUIDv4 reserveRequestId per live reservation attempt so
// distinct node boots sharing a Game Core database and userSub never collide on deterministic sequence IDs,
// while preserving byte-identical retries inside ReserveClient for that single attempt.
type uniqueReservePort struct {
	inner ReservePort
}

func (u uniqueReservePort) Reserve(ctx context.Context, userBearerToken string, req client.ReserveRequest) (client.ReserveResult, error) {
	if id, err := newUUIDv4(); err == nil {
		req.ReserveRequestID = id
	}
	return u.inner.Reserve(ctx, userBearerToken, req)
}

func newUUIDv4() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%s-%s-%s-%s-%s",
		hex.EncodeToString(b[0:4]),
		hex.EncodeToString(b[4:6]),
		hex.EncodeToString(b[6:8]),
		hex.EncodeToString(b[8:10]),
		hex.EncodeToString(b[10:16]),
	), nil
}

func (a *TransportAdapter) Hello(
	ctx context.Context,
	connID string,
	claims auth.Claims,
	rawToken string,
	msg protocol.RealtimeGameHelloMessage,
	sink transport.OutboundSink,
) error {
	if a.drainCtrl != nil && a.drainCtrl.IsDraining() {
		a.manager.BeginDrain()
	}
	a.registerToken(rawToken, claims.Sub)
	a.registerSink(connID, sink)
	a.manager.Connect(connID)

	raw, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	outs, err := a.manager.HandleClientMessage(ctx, connID, raw)
	a.dispatchOutputs(outs)
	if a.drainCtrl != nil {
		a.drainCtrl.Notify()
	}
	return err
}

func (a *TransportAdapter) Resume(
	ctx context.Context,
	connID string,
	claims auth.Claims,
	rawToken string,
	msg protocol.RealtimeGameResumeMessage,
	sink transport.OutboundSink,
) error {
	a.registerToken(rawToken, claims.Sub)
	a.registerSink(connID, sink)
	a.manager.Connect(connID)

	raw, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	outs, err := a.manager.HandleClientMessage(ctx, connID, raw)
	a.dispatchOutputs(outs)
	if a.drainCtrl != nil {
		a.drainCtrl.Notify()
	}
	return err
}

func (a *TransportAdapter) HandleMessage(ctx context.Context, connID string, msg any, sink transport.OutboundSink) error {
	a.registerSink(connID, sink)
	raw, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	outs, err := a.manager.HandleClientMessage(ctx, connID, raw)
	a.dispatchOutputs(outs)
	if a.drainCtrl != nil {
		a.drainCtrl.Notify()
	}
	return err
}

func (a *TransportAdapter) Close(ctx context.Context, connID string, _ string) error {
	outs, err := a.manager.Disconnect(ctx, connID)
	a.dispatchOutputs(outs)
	a.removeSink(connID)
	if a.drainCtrl != nil {
		a.drainCtrl.Notify()
	}
	return err
}
