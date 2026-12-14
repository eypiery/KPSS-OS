package transport

import (
	"context"

	"dev.kpssos.realtimegame/internal/auth"
	"dev.kpssos.realtimegame/internal/protocol"
)

// OutboundSink sends server -> client protocol messages and closes the underlying WebSocket connection.
// Implementations are concurrency-safe so session/expiry/finalize callbacks can push frames asynchronously.
type OutboundSink interface {
	Send(msg any) error
	Close(reason string) error
}

// SessionPort is the transport-to-session boundary implemented by W12-GB/GC in internal/session.
type SessionPort interface {
	Hello(ctx context.Context, connID string, claims auth.Claims, rawToken string, msg protocol.RealtimeGameHelloMessage, sink OutboundSink) error
	Resume(ctx context.Context, connID string, claims auth.Claims, rawToken string, msg protocol.RealtimeGameResumeMessage, sink OutboundSink) error
	HandleMessage(ctx context.Context, connID string, msg any, sink OutboundSink) error
	Close(ctx context.Context, connID string, reason string) error
}
