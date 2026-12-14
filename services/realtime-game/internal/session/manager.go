package session

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"
	"time"

	"dev.kpssos.realtimegame/internal/checkpoint"
	"dev.kpssos.realtimegame/internal/client"
	"dev.kpssos.realtimegame/internal/journal"
	"dev.kpssos.realtimegame/internal/lease"
)

// ReservePort abstracts Game Core session reservation for Manager.
type ReservePort interface {
	Reserve(ctx context.Context, userBearerToken string, req client.ReserveRequest) (client.ReserveResult, error)
}

// FinalizePort abstracts Game Core session finalization for Manager.
type FinalizePort interface {
	Finalize(ctx context.Context, req client.FinalizeRequest) (client.FinalizeResult, error)
}

// ManagerConfig configures the live runtime session Manager bridging GA2 transport and GB/GC durability.
type ManagerConfig struct {
	Model       ModelConfig
	Checkpoints checkpoint.Store
	Leases      lease.Store
	Journal     *journal.Journal
	Reserve     ReservePort
	Finalize    FinalizePort
	VerifyToken TokenVerifier
	NowMsFn     func() int64
}

// Manager provides a concurrency-safe runtime facade over Step, checkpoints, leases, journal, and Game Core clients.
type Manager struct {
	mu          sync.Mutex
	state       *NodeModelState
	checkpoints checkpoint.Store
	leases      lease.Store
	journal     *journal.Journal
	reserve     ReservePort
	finalize    FinalizePort
	verifyToken TokenVerifier
	nowMsFn     func() int64
}

// NewManager initializes a Manager, pre-loading any persisted checkpoints from cfg.Checkpoints.
func NewManager(ctx context.Context, cfg ManagerConfig) (*Manager, error) {
	cpStore := cfg.Checkpoints
	if cpStore == nil {
		cpStore = checkpoint.NewMemoryStore()
	}
	leaseStore := cfg.Leases
	if leaseStore == nil {
		leaseStore = lease.NewMemoryStore()
	}
	j := cfg.Journal
	if j == nil {
		var err error
		j, err = journal.Open(journal.Config{})
		if err != nil {
			return nil, err
		}
	}
	verify := cfg.VerifyToken
	if verify == nil {
		verify = DefaultTokenVerifier
	}
	nowMsFn := cfg.NowMsFn
	if nowMsFn == nil {
		nowMsFn = func() int64 { return time.Now().UnixMilli() }
	}

	existingCPs, err := cpStore.List(ctx)
	if err != nil {
		return nil, err
	}

	state := CreateModelState(cfg.Model, existingCPs)
	// Seed tombstones from durable journal so safe-terminated sessions stay tombstoned across restarts.
	for _, cp := range existingCPs {
		if tb, ok := j.HasTombstone(cp.SessionID); ok {
			state.Tombstones[cp.SessionID] = TombstoneRecord{
				SessionID:      tb.SessionID,
				Reason:         tb.Reason,
				TombstonedAtMs: tb.TombstonedAtMs,
			}
		}
	}

	return &Manager{
		state:       state,
		checkpoints: cpStore,
		leases:      leaseStore,
		journal:     j,
		reserve:     cfg.Reserve,
		finalize:    cfg.Finalize,
		verifyToken: verify,
		nowMsFn:     nowMsFn,
	}, nil
}

// Connect registers a newly opened WebSocket connection.
func (m *Manager) Connect(connectionID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	res := Step(m.state, ModelInput{Type: "connect", ConnectionID: connectionID}, m.nowMsFn(), m.verifyToken)
	m.state = res.State
}

// BeginDrain transitions the node into draining mode without dropping active sessions.
func (m *Manager) BeginDrain() {
	m.mu.Lock()
	defer m.mu.Unlock()
	res := Step(m.state, ModelInput{Type: "drain"}, m.nowMsFn(), m.verifyToken)
	m.state = res.State
}

// IsDraining reports whether the node is currently draining.
func (m *Manager) IsDraining() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.state.Draining
}

// ActiveSessionCount returns the number of active/finalizing sessions plus in-flight reserves.
func (m *Manager) ActiveSessionCount() int {
	m.mu.Lock()
	defer m.mu.Unlock()
	return occupiedSlotCount(m.state)
}

// Disconnect detaches a connection and persists any active session checkpoint.
func (m *Manager) Disconnect(ctx context.Context, connectionID string) ([]ModelOutput, error) {
	m.mu.Lock()
	nowMs := m.nowMsFn()
	res := Step(m.state, ModelInput{Type: "disconnect", ConnectionID: connectionID}, nowMs, m.verifyToken)
	m.state = res.State
	m.mu.Unlock()

	extraOut, err := m.executeEffects(ctx, res.Effects)
	if err != nil {
		return res.Outputs, err
	}
	return append(res.Outputs, extraOut...), nil
}

// Tick checks handshake timeouts, rebind grace expirations, and session expirations.
func (m *Manager) Tick(ctx context.Context) ([]ModelOutput, error) {
	m.mu.Lock()
	nowMs := m.nowMsFn()
	res := Step(m.state, ModelInput{Type: "tick"}, nowMs, m.verifyToken)
	m.state = res.State
	m.mu.Unlock()

	extraOut, err := m.executeEffects(ctx, res.Effects)
	if err != nil {
		return res.Outputs, err
	}
	return append(res.Outputs, extraOut...), nil
}

// HandleClientMessage processes one raw JSON message from connectionID and executes resulting effects.
func (m *Manager) HandleClientMessage(ctx context.Context, connectionID string, rawMessage []byte) ([]ModelOutput, error) {
	m.mu.Lock()
	nowMs := m.nowMsFn()
	// Ensure checkpoint, lease, & tombstone stores reflect cross-node state on resume.
	if err := m.syncIfResume(ctx, rawMessage); err != nil {
		m.mu.Unlock()
		return nil, err
	}
	res := Step(m.state, ModelInput{
		Type:         "client-message",
		ConnectionID: connectionID,
		Message:      json.RawMessage(rawMessage),
	}, nowMs, m.verifyToken)
	m.state = res.State
	m.mu.Unlock()

	extraOut, err := m.executeEffects(ctx, res.Effects)
	if err != nil {
		return res.Outputs, err
	}
	return append(res.Outputs, extraOut...), nil
}

func (m *Manager) syncIfResume(ctx context.Context, rawMessage []byte) error {
	obj, ok := decodeRawMessage(rawMessage)
	if !ok || obj["type"] != "resume" {
		return nil
	}
	sid, _ := obj["sessionId"].(string)
	if sid == "" {
		return nil
	}
	if tb, hasTb := m.journal.HasTombstone(sid); hasTb {
		m.state.Tombstones[sid] = TombstoneRecord{
			SessionID:      tb.SessionID,
			Reason:         tb.Reason,
			TombstonedAtMs: tb.TombstonedAtMs,
		}
	}
	if _, inMem := m.state.Checkpoints[sid]; !inMem {
		if cp, found, err := m.checkpoints.Load(ctx, sid); err == nil && found {
			m.state.Checkpoints[sid] = cp
		} else if err != nil {
			return err
		}
	}
	if rec, found, err := m.leases.Inspect(ctx, sid); err == nil && found {
		m.state.Leases[sid] = LeaseRecord{
			SessionID:    rec.SessionID,
			OwnerNodeID:  rec.OwnerNodeID,
			AcquiredAtMs: rec.AcquiredAtMs,
			ExpiresAtMs:  rec.ExpiresAtMs,
		}
	}
	return nil
}

func (m *Manager) executeEffects(ctx context.Context, effects []ModelEffect) ([]ModelOutput, error) {
	var followUpOutputs []ModelOutput

	for _, eff := range effects {
		switch eff.Type {
		case "save-checkpoint":
			if eff.Checkpoint != nil {
				if err := m.checkpoints.Save(ctx, *eff.Checkpoint); err != nil {
					return followUpOutputs, err
				}
			}
		case "acquire-lease":
			nowMs := m.nowMsFn()
			ttl := m.state.Config.LeaseTtlMs
			if eff.ExpiresAtMs != nil && *eff.ExpiresAtMs > nowMs {
				ttl = *eff.ExpiresAtMs - nowMs
			}
			leaseRes, err := m.leases.Acquire(ctx, eff.SessionID, eff.OwnerNodeID, nowMs, ttl)
			if err != nil {
				return followUpOutputs, err
			}
			if !leaseRes.Acquired {
				return followUpOutputs, fmt.Errorf("lease for session %s held by %s until %d", eff.SessionID, leaseRes.HeldBy, leaseRes.ExpiresAtMs)
			}
		case "release-lease":
			if err := m.leases.Release(ctx, eff.SessionID, eff.OwnerNodeID); err != nil {
				return followUpOutputs, err
			}
		case "write-tombstone":
			ts := m.nowMsFn()
			if eff.TombstonedAtMs != nil {
				ts = *eff.TombstonedAtMs
			}
			if err := m.journal.WriteTombstone(eff.SessionID, eff.Reason, ts); err != nil {
				return followUpOutputs, err
			}
		case "reserve":
			if m.reserve == nil || eff.Request == nil {
				continue
			}
			resOut, err := m.reserve.Reserve(ctx, eff.Token, *eff.Request)
			var input ModelInput
			if err != nil {
				input = ModelInput{
					Type:             "reserve-response",
					ConnectionID:     eff.ConnectionID,
					ReserveRequestID: eff.Request.ReserveRequestID,
					OK:               false,
					Retryable:        true,
					Failure:          &client.ReserveFailure{Code: "RESERVE_FAILED", Message: err.Error()},
				}
			} else if resOut.OK && resOut.Response != nil {
				input = ModelInput{
					Type:             "reserve-response",
					ConnectionID:     eff.ConnectionID,
					ReserveRequestID: eff.Request.ReserveRequestID,
					OK:               true,
					Response:         resOut.Response,
				}
			} else {
				input = ModelInput{
					Type:             "reserve-response",
					ConnectionID:     eff.ConnectionID,
					ReserveRequestID: eff.Request.ReserveRequestID,
					OK:               false,
					Retryable:        !resOut.Terminal,
					Failure:          resOut.Failure,
				}
			}
			m.mu.Lock()
			stepRes := Step(m.state, input, m.nowMsFn(), m.verifyToken)
			m.state = stepRes.State
			m.mu.Unlock()
			followUpOutputs = append(followUpOutputs, stepRes.Outputs...)
			nested, nestedErr := m.executeEffects(ctx, stepRes.Effects)
			followUpOutputs = append(followUpOutputs, nested...)
			if nestedErr != nil {
				return followUpOutputs, nestedErr
			}
		case "finalize":
			if m.finalize == nil || eff.Body == nil {
				continue
			}
			finOut, err := m.finalize.Finalize(ctx, *eff.Body)
			var input ModelInput
			if err != nil {
				input = ModelInput{
					Type:      "finalize-response",
					SessionID: eff.SessionID,
					OK:        false,
					Retryable: true,
				}
			} else if finOut.OK && finOut.Response != nil {
				input = ModelInput{
					Type:      "finalize-response",
					SessionID: eff.SessionID,
					OK:        true,
					Status:    finOut.Response.Status,
				}
			} else {
				code := ""
				if finOut.Failure != nil {
					code = finOut.Failure.Code
				}
				input = ModelInput{
					Type:      "finalize-response",
					SessionID: eff.SessionID,
					OK:        false,
					Retryable: !finOut.Terminal,
					Code:      code,
				}
			}
			m.mu.Lock()
			stepRes := Step(m.state, input, m.nowMsFn(), m.verifyToken)
			m.state = stepRes.State
			m.mu.Unlock()
			followUpOutputs = append(followUpOutputs, stepRes.Outputs...)
			nested, nestedErr := m.executeEffects(ctx, stepRes.Effects)
			followUpOutputs = append(followUpOutputs, nested...)
			if nestedErr != nil {
				return followUpOutputs, nestedErr
			}
		}
	}
	return followUpOutputs, nil
}
