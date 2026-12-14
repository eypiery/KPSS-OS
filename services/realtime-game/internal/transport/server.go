package transport

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"net/http"
	"sync"
	"time"

	"dev.kpssos.realtimegame/internal/auth"
	"dev.kpssos.realtimegame/internal/drain"
	"dev.kpssos.realtimegame/internal/protocol"
	"dev.kpssos.realtimegame/internal/telemetry"
)

type connPhase int

const (
	phaseAwaitingHandshake connPhase = iota
	phaseActive
	phaseClosed
)

// ServerConfig configures the WebSocket transport HTTP handler.
type ServerConfig struct {
	Verifier          *auth.Verifier
	Session           SessionPort
	Drain             *drain.Controller
	Telemetry         *telemetry.Recorder
	HandshakeDeadline time.Duration
	MaxMessageBytes   int
	Now               func() time.Time
}

// Handler serves WebSocket connections, enforcing §RT14, handshake deadlines, frame bounds, and protocol decoding.
type Handler struct {
	verifier          *auth.Verifier
	session           SessionPort
	drain             *drain.Controller
	telemetry         *telemetry.Recorder
	handshakeDeadline time.Duration
	maxMessageBytes   int
	now               func() time.Time
}

// NewHandler constructs a WebSocket transport Handler.
func NewHandler(cfg ServerConfig) (*Handler, error) {
	if cfg.Verifier == nil {
		return nil, errors.New("transport requires non-nil auth.Verifier")
	}
	if cfg.Session == nil {
		return nil, errors.New("transport requires non-nil SessionPort")
	}
	deadline := cfg.HandshakeDeadline
	if deadline <= 0 {
		deadline = 5 * time.Second
	}
	maxBytes := cfg.MaxMessageBytes
	if maxBytes <= 0 || maxBytes > protocol.MaxMessageBytes {
		maxBytes = protocol.MaxMessageBytes
	}
	nowFn := cfg.Now
	if nowFn == nil {
		nowFn = time.Now
	}
	return &Handler{
		verifier:          cfg.Verifier,
		session:           cfg.Session,
		drain:             cfg.Drain,
		telemetry:         cfg.Telemetry,
		handshakeDeadline: deadline,
		maxMessageBytes:   maxBytes,
		now:               nowFn,
	}, nil
}

// ServeHTTP upgrades the HTTP connection and runs the protocol read loop until closure.
func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	wsConn, err := Upgrade(w, r)
	if err != nil {
		return
	}

	connID := newConnID()
	sc := &serverConn{
		ws:      wsConn,
		handler: h,
		connID:  connID,
		phase:   phaseAwaitingHandshake,
	}

	closeReason := "connection-closed"
	defer func() {
		sc.stopTimer()
		_ = wsConn.Close()
		_ = h.session.Close(context.Background(), connID, closeReason)
	}()

	sc.startHandshakeTimer(h.handshakeDeadline)

	for {
		raw, err := wsConn.ReadTextMessage(h.maxMessageBytes)
		if err != nil {
			switch {
			case errors.Is(err, ErrFrameTooLarge):
				closeReason = "message-too-large"
				sc.sendErrorAndTerminate("MESSAGE_TOO_LARGE", "Frame exceeds maximum allowed size.", protocol.RealtimeGameTerminationOutcomeProtocolError, 1009)
			case errors.Is(err, ErrClientClosed):
				closeReason = "client-closed"
			case errors.Is(err, ErrUnsupportedOpcode), errors.Is(err, ErrInvalidUTF8), errors.Is(err, ErrProtocolFrame):
				closeReason = "protocol-frame-error"
				sc.sendErrorAndTerminate("PROTOCOL_ERROR", err.Error(), protocol.RealtimeGameTerminationOutcomeProtocolError, 1002)
			default:
				closeReason = "read-error"
			}
			return
		}

		msg, err := protocol.DecodeClientMessage(raw)
		if err != nil {
			switch {
			case errors.Is(err, protocol.ErrUnknownMessageType):
				closeReason = "unknown-message-type"
				sc.sendErrorAndTerminate("UNKNOWN_MESSAGE_TYPE", err.Error(), protocol.RealtimeGameTerminationOutcomeProtocolError, 1002)
			case errors.Is(err, protocol.ErrMessageTooLarge):
				closeReason = "message-too-large"
				sc.sendErrorAndTerminate("MESSAGE_TOO_LARGE", err.Error(), protocol.RealtimeGameTerminationOutcomeProtocolError, 1009)
			default:
				closeReason = "protocol-violation"
				sc.sendErrorAndTerminate("PROTOCOL_ERROR", err.Error(), protocol.RealtimeGameTerminationOutcomeProtocolError, 1002)
			}
			return
		}

		if shouldClose, reason := h.dispatchMessage(r.Context(), sc, msg); shouldClose {
			closeReason = reason
			return
		}
	}
}

func (h *Handler) dispatchMessage(ctx context.Context, sc *serverConn, msg any) (bool, string) {
	switch m := msg.(type) {
	case protocol.RealtimeGamePingMessage:
		if sc.currentPhase() == phaseActive {
			if err := h.session.HandleMessage(ctx, sc.connID, m, sc); err != nil {
				return true, "session-ping-error"
			}
			return false, ""
		}
		_ = sc.Send(protocol.RealtimeGamePongMessage{Type: protocol.TypePong})
		return false, ""

	case protocol.RealtimeGameHelloMessage:
		if !sc.claimHandshake() {
			sc.sendErrorAndTerminate("PROTOCOL_ERROR", "Unexpected hello after handshake.", protocol.RealtimeGameTerminationOutcomeProtocolError, 1002)
			return true, "unexpected-hello"
		}
		_, sp := h.telemetry.StartSpan(ctx, telemetry.SpanHandshake, map[string]any{"kind": "hello"})
		claims, err := h.verifier.Verify(m.Token, h.now())
		if err != nil {
			sp.RecordError(err)
			sp.End()
			sc.sendErrorAndTerminate("UNAUTHORIZED", "Bearer token rejected.", protocol.RealtimeGameTerminationOutcomeStartRejected, 1008)
			return true, "unauthorized"
		}
		if h.drain != nil && !h.drain.TryAdmit() {
			sp.End()
			_ = sc.Send(protocol.RealtimeGameTerminatedMessage{
				Type:    protocol.TypeTerminated,
				Outcome: protocol.RealtimeGameTerminationOutcomeDraining,
			})
			_ = sc.Close("draining")
			return true, "draining"
		}
		sp.SetAttribute("sub_present", true)
		sp.End()

		if err := h.session.Hello(ctx, sc.connID, claims, m.Token, m, sc); err != nil {
			return true, "hello-error"
		}
		return sc.isClosed(), "hello-closed"

	case protocol.RealtimeGameResumeMessage:
		if !sc.claimHandshake() {
			sc.sendErrorAndTerminate("PROTOCOL_ERROR", "Unexpected resume after handshake.", protocol.RealtimeGameTerminationOutcomeProtocolError, 1002)
			return true, "unexpected-resume"
		}
		_, sp := h.telemetry.StartSpan(ctx, telemetry.SpanResume, map[string]any{"session_id": m.SessionID})
		claims, err := h.verifier.Verify(m.Token, h.now())
		if err != nil {
			sp.RecordError(err)
			sp.End()
			sc.sendErrorAndTerminate("UNAUTHORIZED", "Bearer token rejected.", protocol.RealtimeGameTerminationOutcomeStartRejected, 1008)
			return true, "unauthorized"
		}
		sp.End()

		if err := h.session.Resume(ctx, sc.connID, claims, m.Token, m, sc); err != nil {
			return true, "resume-error"
		}
		return sc.isClosed(), "resume-closed"

	case protocol.RealtimeGameAnswerMessage, protocol.RealtimeGameLeaveMessage:
		if sc.currentPhase() != phaseActive {
			sc.sendErrorAndTerminate("PROTOCOL_ERROR", "Handshake required before session messages.", protocol.RealtimeGameTerminationOutcomeProtocolError, 1002)
			return true, "pre-handshake-message"
		}
		if err := h.session.HandleMessage(ctx, sc.connID, m, sc); err != nil {
			return true, "handle-message-error"
		}
		return sc.isClosed(), "session-closed"

	default:
		sc.sendErrorAndTerminate("UNKNOWN_MESSAGE_TYPE", "Unsupported message type.", protocol.RealtimeGameTerminationOutcomeProtocolError, 1002)
		return true, "unknown-message"
	}
}

type serverConn struct {
	mu      sync.Mutex
	ws      *WSConn
	handler *Handler
	connID  string
	phase   connPhase
	timer   *time.Timer
}

func (sc *serverConn) startHandshakeTimer(d time.Duration) {
	sc.mu.Lock()
	defer sc.mu.Unlock()
	if sc.phase != phaseAwaitingHandshake {
		return
	}
	sc.timer = time.AfterFunc(d, func() {
		sc.mu.Lock()
		if sc.phase != phaseAwaitingHandshake {
			sc.mu.Unlock()
			return
		}
		sc.phase = phaseClosed
		sc.mu.Unlock()

		_ = sc.sendRaw(protocol.RealtimeGameTerminatedMessage{
			Type:    protocol.TypeTerminated,
			Outcome: protocol.RealtimeGameTerminationOutcomeProtocolError,
		})
		_ = sc.ws.WriteClose(1002, "handshake-timeout")
		_ = sc.ws.Close()
	})
}

func (sc *serverConn) stopTimer() {
	sc.mu.Lock()
	t := sc.timer
	sc.timer = nil
	sc.mu.Unlock()
	if t != nil {
		t.Stop()
	}
}

func (sc *serverConn) claimHandshake() bool {
	sc.mu.Lock()
	defer sc.mu.Unlock()
	if sc.phase != phaseAwaitingHandshake {
		return false
	}
	sc.phase = phaseActive
	if sc.timer != nil {
		sc.timer.Stop()
		sc.timer = nil
	}
	return true
}

func (sc *serverConn) currentPhase() connPhase {
	sc.mu.Lock()
	defer sc.mu.Unlock()
	return sc.phase
}

func (sc *serverConn) isClosed() bool {
	sc.mu.Lock()
	defer sc.mu.Unlock()
	return sc.phase == phaseClosed
}

// Send implements OutboundSink.
func (sc *serverConn) Send(msg any) error {
	sc.mu.Lock()
	closed := sc.phase == phaseClosed
	sc.mu.Unlock()
	if closed {
		return errors.New("connection closed")
	}
	return sc.sendRaw(msg)
}

func (sc *serverConn) sendRaw(msg any) error {
	payload, err := protocol.EncodeServerMessage(msg)
	if err != nil {
		return err
	}
	return sc.ws.WriteText(payload)
}

// Close implements OutboundSink.
func (sc *serverConn) Close(reason string) error {
	sc.mu.Lock()
	already := sc.phase == phaseClosed
	sc.phase = phaseClosed
	if sc.timer != nil {
		sc.timer.Stop()
		sc.timer = nil
	}
	sc.mu.Unlock()

	if already {
		return nil
	}
	_ = sc.ws.WriteClose(1000, reason)
	return sc.ws.Close()
}

func (sc *serverConn) sendErrorAndTerminate(code, message string, outcome protocol.RealtimeGameTerminationOutcome, wsCloseCode uint16) {
	sc.mu.Lock()
	already := sc.phase == phaseClosed
	sc.phase = phaseClosed
	if sc.timer != nil {
		sc.timer.Stop()
		sc.timer = nil
	}
	sc.mu.Unlock()

	if already {
		return
	}
	_ = sc.sendRaw(protocol.RealtimeGameErrorMessage{
		Type:    protocol.TypeError,
		Code:    code,
		Message: message,
	})
	_ = sc.sendRaw(protocol.RealtimeGameTerminatedMessage{
		Type:    protocol.TypeTerminated,
		Outcome: outcome,
	})
	_ = sc.ws.WriteClose(wsCloseCode, string(outcome))
	_ = sc.ws.CloseGraceful()
}

func newConnID() string {
	var b [8]byte
	_, _ = rand.Read(b[:])
	return "conn-" + hex.EncodeToString(b[:])
}
