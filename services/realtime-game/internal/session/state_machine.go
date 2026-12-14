package session

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"dev.kpssos.realtimegame/internal/checkpoint"
	"dev.kpssos.realtimegame/internal/client"
)

var forbiddenIdentityKeys = map[string]struct{}{
	"userId":        {},
	"user_id":       {},
	"sub":           {},
	"channel":       {},
	"targetUserId":  {},
	"participantId": {},
}

// DefaultTokenVerifier matches W12-S defaultTokenVerifier (`valid:<sub>` or `sub:<sub>`).
func DefaultTokenVerifier(token string, _ int64) TokenVerifyResult {
	if strings.HasPrefix(token, "valid:") && len(token) > len("valid:") {
		return TokenVerifyResult{OK: true, Sub: token[len("valid:"):]}
	}
	if strings.HasPrefix(token, "sub:") && len(token) > len("sub:") {
		return TokenVerifyResult{OK: true, Sub: token[len("sub:"):]}
	}
	return TokenVerifyResult{OK: false, Code: "UNAUTHORIZED", Message: "Bearer token rejected."}
}

// CreateModelState initializes an isolated NodeModelState with optional pre-loaded checkpoints.
func CreateModelState(cfg ModelConfig, initialCheckpoints []checkpoint.Checkpoint) *NodeModelState {
	if cfg.NodeID == "" {
		cfg.NodeID = "node-1"
	}
	if cfg.PerNodeCap == 0 {
		cfg.PerNodeCap = 100
	}
	if cfg.HandshakeDeadlineMs == 0 {
		cfg.HandshakeDeadlineMs = 5000
	}
	if cfg.GracePeriodMs == 0 {
		cfg.GracePeriodMs = 30000
	}
	if cfg.LeaseTtlMs == 0 {
		cfg.LeaseTtlMs = 15000
	}
	if cfg.MaxAnswers == 0 {
		cfg.MaxAnswers = MaxEvidenceAnswers
	}
	cps := make(map[string]checkpoint.Checkpoint, len(initialCheckpoints))
	for _, cp := range initialCheckpoints {
		cps[cp.SessionID] = checkpoint.CloneCheckpoint(cp)
	}
	return &NodeModelState{
		NodeID:          cfg.NodeID,
		Config:          cfg,
		Draining:        false,
		NextIDSeq:       1,
		Connections:     make(map[string]ConnectionState),
		ConnOrder:       []string{},
		Sessions:        make(map[string]LiveSession),
		SessionOrder:    []string{},
		Checkpoints:     cps,
		Leases:          make(map[string]LeaseRecord),
		Tombstones:      make(map[string]TombstoneRecord),
		ReserveRequests: make(map[string]ReserveTrackingRecord),
	}
}

func cloneModelState(prev *NodeModelState) *NodeModelState {
	conns := make(map[string]ConnectionState, len(prev.Connections))
	for k, c := range prev.Connections {
		var ph *PendingHello
		if c.PendingHello != nil {
			cpScope := cloneScope(c.PendingHello.Start.Scope)
			ph = &PendingHello{
				UserID:           c.PendingHello.UserID,
				ReserveRequestID: c.PendingHello.ReserveRequestID,
				Start:            HelloStart{Mode: c.PendingHello.Start.Mode, Scope: cpScope},
			}
		}
		conns[k] = ConnectionState{
			ConnectionID: c.ConnectionID,
			OpenedAtMs:   c.OpenedAtMs,
			Phase:        c.Phase,
			SessionID:    c.SessionID,
			PendingHello: ph,
		}
	}
	connOrder := make([]string, len(prev.ConnOrder))
	copy(connOrder, prev.ConnOrder)

	sessions := make(map[string]LiveSession, len(prev.Sessions))
	for k, s := range prev.Sessions {
		sessions[k] = cloneLiveSession(s)
	}
	sessionOrder := make([]string, len(prev.SessionOrder))
	copy(sessionOrder, prev.SessionOrder)

	cps := make(map[string]checkpoint.Checkpoint, len(prev.Checkpoints))
	for k, cp := range prev.Checkpoints {
		cps[k] = checkpoint.CloneCheckpoint(cp)
	}
	leases := make(map[string]LeaseRecord, len(prev.Leases))
	for k, l := range prev.Leases {
		leases[k] = l
	}
	tombs := make(map[string]TombstoneRecord, len(prev.Tombstones))
	for k, t := range prev.Tombstones {
		tombs[k] = t
	}
	resReqs := make(map[string]ReserveTrackingRecord, len(prev.ReserveRequests))
	for k, r := range prev.ReserveRequests {
		resReqs[k] = ReserveTrackingRecord{
			UserID:    r.UserID,
			Mode:      r.Mode,
			Scope:     cloneScope(r.Scope),
			SessionID: r.SessionID,
		}
	}
	return &NodeModelState{
		NodeID:          prev.NodeID,
		Config:          prev.Config,
		Draining:        prev.Draining,
		NextIDSeq:       prev.NextIDSeq,
		Connections:     conns,
		ConnOrder:       connOrder,
		Sessions:        sessions,
		SessionOrder:    sessionOrder,
		Checkpoints:     cps,
		Leases:          leases,
		Tombstones:      tombs,
		ReserveRequests: resReqs,
	}
}

func cloneScope(s checkpoint.FinalizeScope) checkpoint.FinalizeScope {
	var subj, topic *string
	if s.SubjectSlug != nil {
		v := *s.SubjectSlug
		subj = &v
	}
	if s.TopicSlug != nil {
		v := *s.TopicSlug
		topic = &v
	}
	return checkpoint.FinalizeScope{Mode: s.Mode, SubjectSlug: subj, TopicSlug: topic}
}

func cloneLiveSession(s LiveSession) LiveSession {
	items := make([]checkpoint.ServerItem, len(s.Items))
	for i, it := range s.Items {
		var qid *string
		if it.QuestionID != nil {
			v := *it.QuestionID
			qid = &v
		}
		opts := make([]string, len(it.Options))
		copy(opts, it.Options)
		items[i] = checkpoint.ServerItem{
			ItemID:       it.ItemID,
			QuestionID:   qid,
			SubjectSlug:  it.SubjectSlug,
			SubjectLabel: it.SubjectLabel,
			TopicSlug:    it.TopicSlug,
			TopicTitle:   it.TopicTitle,
			SectionTitle: it.SectionTitle,
			Prompt:       it.Prompt,
			Options:      opts,
			CorrectIndex: it.CorrectIndex,
			Shape:        it.Shape,
			TimeLimitMs:  it.TimeLimitMs,
			Href:         it.Href,
		}
	}
	ansIDs := make([]string, len(s.AnsweredItemIDs))
	copy(ansIDs, s.AnsweredItemIDs)
	var connID *string
	if s.ConnectionID != nil {
		v := *s.ConnectionID
		connID = &v
	}
	var discAt *int64
	if s.DisconnectedAtMs != nil {
		v := *s.DisconnectedAtMs
		discAt = &v
	}
	var lastSeq *int64
	if s.LastClientSeq != nil {
		v := *s.LastClientSeq
		lastSeq = &v
	}
	return LiveSession{
		SessionID:                s.SessionID,
		UserID:                   s.UserID,
		Mode:                     s.Mode,
		Scope:                    cloneScope(s.Scope),
		ScopeLabel:               s.ScopeLabel,
		ResumeToken:              s.ResumeToken,
		ResumeTokenHash:          s.ResumeTokenHash,
		ExpiresAt:                s.ExpiresAt,
		ExpiresAtMs:              s.ExpiresAtMs,
		Items:                    items,
		CurrentIndex:             s.CurrentIndex,
		Combo:                    s.Combo,
		Score:                    s.Score,
		Evidence:                 checkpoint.NormalizeEvidence(s.Evidence),
		AnsweredItemIDs:          ansIDs,
		Status:                   s.Status,
		ConnectionID:             connID,
		DisconnectedAtMs:         discAt,
		CurrentQuestionShownAtMs: s.CurrentQuestionShownAtMs,
		LastClientSeq:            lastSeq,
		FinalizedSent:            s.FinalizedSent,
		FinalizedConfirmed:       s.FinalizedConfirmed,
	}
}

func parseISOMilli(iso string) int64 {
	t, err := time.Parse(time.RFC3339Nano, iso)
	if err != nil {
		return 0
	}
	return t.UnixMilli()
}

func deterministicUUID(seq int64, kindPrefix string) string {
	return fmt.Sprintf("00000000-0000-4000-%s-%012x", kindPrefix, seq)
}

func deterministicResumeToken(seq int64, sessionID string) string {
	compact := strings.ReplaceAll(sessionID, "-", "")
	if len(compact) > 16 {
		compact = compact[:16]
	}
	return fmt.Sprintf("rtok_%08x_%s", seq, compact)
}

func checkpointFromSession(s LiveSession, nowMs int64) checkpoint.Checkpoint {
	return checkpoint.Checkpoint{
		SessionID:       s.SessionID,
		UserID:          s.UserID,
		Mode:            s.Mode,
		Scope:           cloneScope(s.Scope),
		ScopeLabel:      s.ScopeLabel,
		ResumeTokenHash: s.ResumeTokenHash,
		ExpiresAt:       s.ExpiresAt,
		CheckpointedAt:  checkpoint.FormatISOMilli(nowMs),
		CurrentIndex:    s.CurrentIndex,
		Combo:           s.Combo,
		Score:           s.Score,
		Items:           cloneLiveSession(s).Items,
		Evidence:        checkpoint.NormalizeEvidence(s.Evidence),
		Status:          s.Status,
	}
}

func restoreSessionFromCheckpoint(cp checkpoint.Checkpoint, connectionID *string, resumeToken string, nowMs int64) (LiveSession, error) {
	if checkpoint.HashResumeToken(resumeToken) != cp.ResumeTokenHash {
		return LiveSession{}, fmt.Errorf("resumeToken does not match checkpoint.resumeTokenHash")
	}
	normEv := checkpoint.NormalizeEvidence(cp.Evidence)
	ansIDs := make([]string, len(normEv.Answers))
	for i, a := range normEv.Answers {
		ansIDs[i] = a.ItemID
	}
	var discAt *int64
	if connectionID == nil {
		v := nowMs
		discAt = &v
	}
	items := checkpoint.CloneCheckpoint(cp).Items
	return LiveSession{
		SessionID:                cp.SessionID,
		UserID:                   cp.UserID,
		Mode:                     cp.Mode,
		Scope:                    cloneScope(cp.Scope),
		ScopeLabel:               cp.ScopeLabel,
		ResumeToken:              resumeToken,
		ResumeTokenHash:          cp.ResumeTokenHash,
		ExpiresAt:                cp.ExpiresAt,
		ExpiresAtMs:              parseISOMilli(cp.ExpiresAt),
		Items:                    items,
		CurrentIndex:             cp.CurrentIndex,
		Combo:                    cp.Combo,
		Score:                    cp.Score,
		Evidence:                 normEv,
		AnsweredItemIDs:          ansIDs,
		Status:                   cp.Status,
		ConnectionID:             connectionID,
		DisconnectedAtMs:         discAt,
		CurrentQuestionShownAtMs: nowMs,
		LastClientSeq:            nil,
		FinalizedSent:            cp.Status == checkpoint.StatusFinalizing || cp.Status == checkpoint.StatusFinished || cp.Status == checkpoint.StatusExpired,
		FinalizedConfirmed:       cp.Status == checkpoint.StatusFinished,
	}, nil
}

func putSession(state *NodeModelState, s LiveSession) {
	if _, exists := state.Sessions[s.SessionID]; !exists {
		state.SessionOrder = append(state.SessionOrder, s.SessionID)
	}
	state.Sessions[s.SessionID] = s
}

func putConnection(state *NodeModelState, c ConnectionState) {
	if _, exists := state.Connections[c.ConnectionID]; !exists {
		state.ConnOrder = append(state.ConnOrder, c.ConnectionID)
	}
	state.Connections[c.ConnectionID] = c
}

func occupiedSlotCount(state *NodeModelState) int {
	count := 0
	for _, s := range state.Sessions {
		if s.Status == checkpoint.StatusActive || s.Status == checkpoint.StatusFinalizing {
			count++
		}
	}
	for _, c := range state.Connections {
		if c.Phase == PhaseReserving {
			count++
		}
	}
	return count
}

func isNodeAtCapacity(state *NodeModelState) bool {
	return occupiedSlotCount(state) >= state.Config.PerNodeCap
}

func acquirePureLease(leases map[string]LeaseRecord, sessionID, ownerNodeID string, nowMs, ttlMs int64) (LeaseRecord, bool) {
	if existing, ok := leases[sessionID]; ok {
		if existing.OwnerNodeID != ownerNodeID && nowMs < existing.ExpiresAtMs {
			return LeaseRecord{}, false
		}
	}
	rec := LeaseRecord{
		SessionID:    sessionID,
		OwnerNodeID:  ownerNodeID,
		AcquiredAtMs: nowMs,
		ExpiresAtMs:  nowMs + ttlMs,
	}
	leases[sessionID] = rec
	return rec, true
}

func releasePureLease(leases map[string]LeaseRecord, sessionID, ownerNodeID string) {
	if existing, ok := leases[sessionID]; ok && existing.OwnerNodeID == ownerNodeID {
		delete(leases, sessionID)
	}
}

func emitMessage(outputs *[]ModelOutput, connectionID string, msg ServerMessage) {
	m := msg
	*outputs = append(*outputs, ModelOutput{
		ConnectionID: connectionID,
		Kind:         "message",
		Message:      &m,
	})
}

func closeConnection(state *NodeModelState, outputs *[]ModelOutput, connectionID, reason string) {
	if existing, ok := state.Connections[connectionID]; ok {
		existing.Phase = PhaseClosed
		state.Connections[connectionID] = existing
	}
	*outputs = append(*outputs, ModelOutput{
		ConnectionID: connectionID,
		Kind:         "close",
		Reason:       reason,
	})
}

func finalizeOnExpiry(state *NodeModelState, s LiveSession, nowMs int64, outputs *[]ModelOutput, effects *[]ModelEffect, closeReason string) {
	connID := s.ConnectionID
	s.Status = checkpoint.StatusExpired
	s.FinalizedSent = true
	s.ConnectionID = nil
	putSession(state, s)

	cp := checkpointFromSession(s, nowMs)
	state.Checkpoints[s.SessionID] = cp
	*effects = append(*effects, ModelEffect{Type: "save-checkpoint", Checkpoint: &cp})

	body := BuildFinalizeRequest(s.SessionID, s.Evidence, checkpoint.FormatISOMilli(nowMs))
	*effects = append(*effects, ModelEffect{Type: "finalize", SessionID: s.SessionID, Body: &body})

	releasePureLease(state.Leases, s.SessionID, state.NodeID)
	*effects = append(*effects, ModelEffect{Type: "release-lease", SessionID: s.SessionID, OwnerNodeID: state.NodeID})

	if connID != nil {
		emitMessage(outputs, *connID, ServerMessage{Type: "finalize-status", State: "pending_confirmation"})
		emitMessage(outputs, *connID, ServerMessage{Type: "terminated", Outcome: "expired"})
		closeConnection(state, outputs, *connID, closeReason)
	}
}

func safeTerminateSession(state *NodeModelState, sessionID, reason string, nowMs int64, effects *[]ModelEffect) {
	if existing, ok := state.Sessions[sessionID]; ok {
		existing.Status = checkpoint.StatusSafeTerminated
		existing.ConnectionID = nil
		putSession(state, existing)
		cp := checkpointFromSession(existing, nowMs)
		state.Checkpoints[sessionID] = cp
		*effects = append(*effects, ModelEffect{Type: "save-checkpoint", Checkpoint: &cp})
	} else if cp, ok := state.Checkpoints[sessionID]; ok {
		updated := checkpoint.CloneCheckpoint(cp)
		updated.Status = checkpoint.StatusSafeTerminated
		updated.CheckpointedAt = checkpoint.FormatISOMilli(nowMs)
		state.Checkpoints[sessionID] = updated
		*effects = append(*effects, ModelEffect{Type: "save-checkpoint", Checkpoint: &updated})
	}
	state.Tombstones[sessionID] = TombstoneRecord{
		SessionID:      sessionID,
		Reason:         reason,
		TombstonedAtMs: nowMs,
	}
	t := nowMs
	*effects = append(*effects, ModelEffect{
		Type:           "write-tombstone",
		SessionID:      sessionID,
		Reason:         reason,
		TombstonedAtMs: &t,
	})
	if l, ok := state.Leases[sessionID]; ok && l.OwnerNodeID == state.NodeID {
		releasePureLease(state.Leases, sessionID, state.NodeID)
		*effects = append(*effects, ModelEffect{Type: "release-lease", SessionID: sessionID, OwnerNodeID: state.NodeID})
	}
}

func decodeRawMessage(raw json.RawMessage) (map[string]any, bool) {
	if len(bytes.TrimSpace(raw)) == 0 {
		return nil, false
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	var parsed any
	if err := dec.Decode(&parsed); err != nil {
		return nil, false
	}
	obj, ok := parsed.(map[string]any)
	return obj, ok
}

func containsForbiddenIdentityKey(v any) string {
	switch val := v.(type) {
	case []any:
		for _, elem := range val {
			if hit := containsForbiddenIdentityKey(elem); hit != "" {
				return hit
			}
		}
	case map[string]any:
		for k, elem := range val {
			if _, banned := forbiddenIdentityKeys[k]; banned {
				return k
			}
			if hit := containsForbiddenIdentityKey(elem); hit != "" {
				return hit
			}
		}
	}
	return ""
}

func parseValidScope(raw any) (checkpoint.FinalizeScope, bool) {
	m, ok := raw.(map[string]any)
	if !ok {
		return checkpoint.FinalizeScope{}, false
	}
	for k := range m {
		if k != "mode" && k != "subjectSlug" && k != "topicSlug" {
			return checkpoint.FinalizeScope{}, false
		}
	}
	modeStr, _ := m["mode"].(string)
	_, hasSubj := m["subjectSlug"]
	_, hasTopic := m["topicSlug"]

	switch checkpoint.ScopeMode(modeStr) {
	case checkpoint.ScopeModeKarisik:
		if hasSubj || hasTopic {
			return checkpoint.FinalizeScope{}, false
		}
		return checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeKarisik}, true
	case checkpoint.ScopeModeDers:
		subj, ok := m["subjectSlug"].(string)
		if !ok || subj == "" || hasTopic {
			return checkpoint.FinalizeScope{}, false
		}
		return checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeDers, SubjectSlug: &subj}, true
	case checkpoint.ScopeModeKonu:
		subj, ok1 := m["subjectSlug"].(string)
		topic, ok2 := m["topicSlug"].(string)
		if !ok1 || subj == "" || !ok2 || topic == "" {
			return checkpoint.FinalizeScope{}, false
		}
		return checkpoint.FinalizeScope{Mode: checkpoint.ScopeModeKonu, SubjectSlug: &subj, TopicSlug: &topic}, true
	default:
		return checkpoint.FinalizeScope{}, false
	}
}

func parseValidHello(raw map[string]any) (token string, start HelloStart, ok bool) {
	tStr, _ := raw["type"].(string)
	tok, _ := raw["token"].(string)
	if tStr != "hello" || tok == "" {
		return "", HelloStart{}, false
	}
	startMap, okStart := raw["start"].(map[string]any)
	if !okStart {
		return "", HelloStart{}, false
	}
	modeStr, _ := startMap["mode"].(string)
	if modeStr != string(checkpoint.GameModeHizliTur) {
		return "", HelloStart{}, false
	}
	scope, okScope := parseValidScope(startMap["scope"])
	if !okScope {
		return "", HelloStart{}, false
	}
	return tok, HelloStart{Mode: checkpoint.GameModeHizliTur, Scope: scope}, true
}

func parseValidResume(raw map[string]any) (token, sessionID, resumeToken string, ok bool) {
	tStr, _ := raw["type"].(string)
	tok, _ := raw["token"].(string)
	sid, _ := raw["sessionId"].(string)
	rtok, _ := raw["resumeToken"].(string)
	if tStr != "resume" || tok == "" || sid == "" || len(rtok) < 16 {
		return "", "", "", false
	}
	return tok, sid, rtok, true
}

func parseJSONInt(v any) (int64, bool) {
	num, ok := v.(json.Number)
	if !ok {
		return 0, false
	}
	s := num.String()
	if i, err := strconv.ParseInt(s, 10, 64); err == nil {
		return i, true
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil || math.IsNaN(f) || math.IsInf(f, 0) || math.Trunc(f) != f {
		return 0, false
	}
	return int64(f), true
}

// Step executes a pure deterministic transition on prevState matching W12-S step(state, input, nowMs).
func Step(prevState *NodeModelState, input ModelInput, nowMs int64, verify TokenVerifier) StepResult {
	if verify == nil {
		verify = DefaultTokenVerifier
	}
	state := cloneModelState(prevState)
	outputs := []ModelOutput{}
	effects := []ModelEffect{}

	switch input.Type {
	case "connect":
		putConnection(state, ConnectionState{
			ConnectionID: input.ConnectionID,
			OpenedAtMs:   nowMs,
			Phase:        PhaseAwaitingHandshake,
		})
		return StepResult{State: state, Outputs: outputs, Effects: effects}

	case "drain":
		state.Draining = true
		return StepResult{State: state, Outputs: outputs, Effects: effects}

	case "disconnect":
		if conn, ok := state.Connections[input.ConnectionID]; ok {
			if conn.Phase == PhaseActive && conn.SessionID != "" {
				if sess, sOK := state.Sessions[conn.SessionID]; sOK && sess.Status == checkpoint.StatusActive {
					sess.ConnectionID = nil
					disc := nowMs
					sess.DisconnectedAtMs = &disc
					putSession(state, sess)
					cp := checkpointFromSession(sess, nowMs)
					state.Checkpoints[sess.SessionID] = cp
					effects = append(effects, ModelEffect{Type: "save-checkpoint", Checkpoint: &cp})
				}
			}
			conn.Phase = PhaseClosed
			state.Connections[input.ConnectionID] = conn
		}
		return StepResult{State: state, Outputs: outputs, Effects: effects}

	case "tick":
		for _, cid := range state.ConnOrder {
			conn := state.Connections[cid]
			if IsHandshakeTimedOut(conn.Phase, conn.OpenedAtMs, nowMs, state.Config.HandshakeDeadlineMs) {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "protocol-error"})
				closeConnection(state, &outputs, conn.ConnectionID, "handshake-timeout")
			}
		}
		for _, sid := range state.SessionOrder {
			sess := state.Sessions[sid]
			if sess.Status != checkpoint.StatusActive {
				continue
			}
			if sess.ConnectionID == nil && IsGraceExpired(sess.DisconnectedAtMs, nowMs, state.Config.GracePeriodMs) {
				safeTerminateSession(state, sess.SessionID, "rebind-grace-expired", nowMs, &effects)
			} else if sess.ConnectionID != nil && !sess.FinalizedSent && IsSessionExpired(sess.ExpiresAtMs, nowMs) {
				finalizeOnExpiry(state, sess, nowMs, &outputs, &effects, "session-expired")
			}
		}
		return StepResult{State: state, Outputs: outputs, Effects: effects}

	case "reserve-response":
		conn, ok := state.Connections[input.ConnectionID]
		if !ok || conn.Phase != PhaseReserving || conn.PendingHello == nil || conn.PendingHello.ReserveRequestID != input.ReserveRequestID {
			return StepResult{State: state, Outputs: outputs, Effects: effects}
		}
		pending := conn.PendingHello
		if !input.OK || input.Response == nil {
			code := "RESERVE_FAILED"
			msg := "Session reservation failed."
			if input.Failure != nil {
				if input.Failure.Code != "" {
					code = input.Failure.Code
				}
				if input.Failure.Message != "" {
					msg = input.Failure.Message
				}
			}
			emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "error", Code: code, Message: msg})
			outcome := "start-rejected"
			if input.Retryable {
				outcome = "overloaded"
			}
			emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: outcome})
			closeConnection(state, &outputs, conn.ConnectionID, "reserve-rejected")
			return StepResult{State: state, Outputs: outputs, Effects: effects}
		}

		resp := input.Response
		seq := state.NextIDSeq
		state.NextIDSeq = seq + 1
		resumeToken := deterministicResumeToken(seq, resp.SessionID)
		resumeTokenHash := checkpoint.HashResumeToken(resumeToken)
		serverItems := checkpoint.ToServerItemsFromReserve(resp.Items)

		leaseRec, leased := acquirePureLease(state.Leases, resp.SessionID, state.NodeID, nowMs, state.Config.LeaseTtlMs)
		if !leased {
			emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "overloaded"})
			closeConnection(state, &outputs, conn.ConnectionID, "lease-conflict")
			return StepResult{State: state, Outputs: outputs, Effects: effects}
		}
		expMs := leaseRec.ExpiresAtMs
		effects = append(effects, ModelEffect{
			Type:        "acquire-lease",
			SessionID:   resp.SessionID,
			OwnerNodeID: state.NodeID,
			ExpiresAtMs: &expMs,
		})

		cid := conn.ConnectionID
		sess := LiveSession{
			SessionID:                resp.SessionID,
			UserID:                   pending.UserID,
			Mode:                     resp.Mode,
			Scope:                    cloneScope(resp.Scope),
			ScopeLabel:               resp.ScopeLabel,
			ResumeToken:              resumeToken,
			ResumeTokenHash:          resumeTokenHash,
			ExpiresAt:                resp.ExpiresAt,
			ExpiresAtMs:              parseISOMilli(resp.ExpiresAt),
			Items:                    serverItems,
			CurrentIndex:             0,
			Combo:                    0,
			Score:                    0,
			Evidence:                 checkpoint.FinalizeEvidence{Answers: []checkpoint.FinalizeEvidenceAnswer{}},
			AnsweredItemIDs:          []string{},
			Status:                   checkpoint.StatusActive,
			ConnectionID:             &cid,
			DisconnectedAtMs:         nil,
			CurrentQuestionShownAtMs: nowMs,
			LastClientSeq:            nil,
			FinalizedSent:            false,
			FinalizedConfirmed:       false,
		}
		putSession(state, sess)
		if tr, exists := state.ReserveRequests[input.ReserveRequestID]; exists {
			tr.SessionID = sess.SessionID
			state.ReserveRequests[input.ReserveRequestID] = tr
		}
		state.Connections[conn.ConnectionID] = ConnectionState{
			ConnectionID: conn.ConnectionID,
			OpenedAtMs:   conn.OpenedAtMs,
			Phase:        PhaseActive,
			SessionID:    sess.SessionID,
		}

		cp := checkpointFromSession(sess, nowMs)
		state.Checkpoints[sess.SessionID] = cp
		effects = append(effects, ModelEffect{Type: "save-checkpoint", Checkpoint: &cp})

		emitMessage(&outputs, conn.ConnectionID, ServerMessage{
			Type:        "welcome",
			SessionID:   sess.SessionID,
			ResumeToken: resumeToken,
			ExpiresAt:   sess.ExpiresAt,
			ItemCount:   len(sess.Items),
		})
		q0 := checkpoint.ToQuestionItem(sess.Items[0])
		idx0 := 0
		emitMessage(&outputs, conn.ConnectionID, ServerMessage{
			Type:  "question",
			Index: &idx0,
			Item:  &q0,
		})
		return StepResult{State: state, Outputs: outputs, Effects: effects}

	case "finalize-response":
		sess, ok := state.Sessions[input.SessionID]
		if !ok {
			return StepResult{State: state, Outputs: outputs, Effects: effects}
		}
		if input.OK {
			sess.Status = checkpoint.StatusFinished
			sess.FinalizedConfirmed = true
			putSession(state, sess)
			cp := checkpointFromSession(sess, nowMs)
			state.Checkpoints[sess.SessionID] = cp
			effects = append(effects, ModelEffect{Type: "save-checkpoint", Checkpoint: &cp})

			if l, hasLease := state.Leases[sess.SessionID]; hasLease && l.OwnerNodeID == state.NodeID {
				releasePureLease(state.Leases, sess.SessionID, state.NodeID)
				effects = append(effects, ModelEffect{Type: "release-lease", SessionID: sess.SessionID, OwnerNodeID: state.NodeID})
			}
			if sess.ConnectionID != nil {
				if conn, cOK := state.Connections[*sess.ConnectionID]; cOK && conn.Phase != PhaseClosed {
					emitMessage(&outputs, *sess.ConnectionID, ServerMessage{Type: "finalize-status", State: "confirmed"})
					emitMessage(&outputs, *sess.ConnectionID, ServerMessage{Type: "terminated", Outcome: "finished"})
					closeConnection(state, &outputs, *sess.ConnectionID, "finished")
				}
			}
		} else if !input.Retryable {
			sess.FinalizedConfirmed = false
			putSession(state, sess)
			if sess.ConnectionID != nil {
				if conn, cOK := state.Connections[*sess.ConnectionID]; cOK && conn.Phase != PhaseClosed {
					emitMessage(&outputs, *sess.ConnectionID, ServerMessage{Type: "finalize-status", State: "rejected"})
					emitMessage(&outputs, *sess.ConnectionID, ServerMessage{Type: "terminated", Outcome: "finished"})
					closeConnection(state, &outputs, *sess.ConnectionID, "finalize-rejected")
				}
			}
		}
		return StepResult{State: state, Outputs: outputs, Effects: effects}

	case "client-message":
		conn, ok := state.Connections[input.ConnectionID]
		if !ok || conn.Phase == PhaseClosed {
			return StepResult{State: state, Outputs: outputs, Effects: effects}
		}
		rawMsg, validJSON := decodeRawMessage(input.Message)
		if !validJSON {
			emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "protocol-error"})
			closeConnection(state, &outputs, conn.ConnectionID, "malformed-client-message")
			return StepResult{State: state, Outputs: outputs, Effects: effects}
		}
		msgType, okType := rawMsg["type"].(string)
		if !okType {
			emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "protocol-error"})
			closeConnection(state, &outputs, conn.ConnectionID, "malformed-client-message")
			return StepResult{State: state, Outputs: outputs, Effects: effects}
		}
		if hit := containsForbiddenIdentityKey(rawMsg); hit != "" {
			emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "protocol-error"})
			closeConnection(state, &outputs, conn.ConnectionID, "forbidden-field:"+hit)
			return StepResult{State: state, Outputs: outputs, Effects: effects}
		}

		switch msgType {
		case "ping":
			if len(rawMsg) != 1 {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "protocol-error"})
				closeConnection(state, &outputs, conn.ConnectionID, "invalid-ping")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "pong"})
			return StepResult{State: state, Outputs: outputs, Effects: effects}

		case "hello":
			if conn.Phase != PhaseAwaitingHandshake {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "protocol-error"})
				closeConnection(state, &outputs, conn.ConnectionID, "unexpected-hello")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			tok, start, validHello := parseValidHello(rawMsg)
			if !validHello {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "protocol-error"})
				closeConnection(state, &outputs, conn.ConnectionID, "invalid-hello")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			verified := verify(tok, nowMs)
			if !verified.OK {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "error", Code: verified.Code, Message: verified.Message})
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "start-rejected"})
				closeConnection(state, &outputs, conn.ConnectionID, "unauthorized")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			if state.Draining {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "draining"})
				closeConnection(state, &outputs, conn.ConnectionID, "draining")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			if isNodeAtCapacity(state) {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "overloaded"})
				closeConnection(state, &outputs, conn.ConnectionID, "overloaded")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}

			seq := state.NextIDSeq
			state.NextIDSeq = seq + 1
			reserveReqID := deterministicUUID(seq, "9000")
			conn.Phase = PhaseReserving
			conn.PendingHello = &PendingHello{
				UserID:           verified.Sub,
				ReserveRequestID: reserveReqID,
				Start:            HelloStart{Mode: start.Mode, Scope: cloneScope(start.Scope)},
			}
			state.Connections[conn.ConnectionID] = conn
			state.ReserveRequests[reserveReqID] = ReserveTrackingRecord{
				UserID: verified.Sub,
				Mode:   start.Mode,
				Scope:  cloneScope(start.Scope),
			}
			reqCopy := client.ReserveRequest{
				ReserveRequestID: reserveReqID,
				Mode:             start.Mode,
				Scope:            cloneScope(start.Scope),
			}
			effects = append(effects, ModelEffect{
				Type:         "reserve",
				ConnectionID: conn.ConnectionID,
				UserID:       verified.Sub,
				Token:        tok,
				Request:      &reqCopy,
			})
			return StepResult{State: state, Outputs: outputs, Effects: effects}

		case "resume":
			if conn.Phase != PhaseAwaitingHandshake {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "protocol-error"})
				closeConnection(state, &outputs, conn.ConnectionID, "invalid-resume")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			tok, sessionID, resumeTok, validRes := parseValidResume(rawMsg)
			if !validRes {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "protocol-error"})
				closeConnection(state, &outputs, conn.ConnectionID, "invalid-resume")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			verified := verify(tok, nowMs)
			if !verified.OK {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "error", Code: verified.Code, Message: verified.Message})
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "start-rejected"})
				closeConnection(state, &outputs, conn.ConnectionID, "unauthorized")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			if _, tombstoned := state.Tombstones[sessionID]; tombstoned {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "safe-terminated"})
				closeConnection(state, &outputs, conn.ConnectionID, "tombstoned")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}

			existingLive, hasLive := state.Sessions[sessionID]
			cp, hasCP := state.Checkpoints[sessionID]
			if !hasCP && !hasLive {
				safeTerminateSession(state, sessionID, "missing-checkpoint-rebind", nowMs, &effects)
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "safe-terminated"})
				closeConnection(state, &outputs, conn.ConnectionID, "safe-terminated")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}

			ownerUserID := cp.UserID
			expectedHash := cp.ResumeTokenHash
			currentStatus := cp.Status
			if hasLive {
				ownerUserID = existingLive.UserID
				expectedHash = existingLive.ResumeTokenHash
				currentStatus = existingLive.Status
			}

			if verified.Sub != ownerUserID {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "identity-mismatch"})
				closeConnection(state, &outputs, conn.ConnectionID, "identity-mismatch")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			if checkpoint.HashResumeToken(resumeTok) != expectedHash {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{
					Type:    "error",
					Code:    "INVALID_RESUME_TOKEN",
					Message: "Resume token does not match session.",
				})
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "start-rejected"})
				closeConnection(state, &outputs, conn.ConnectionID, "invalid-resume-token")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}

			if currentStatus == checkpoint.StatusSafeTerminated {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "safe-terminated"})
				closeConnection(state, &outputs, conn.ConnectionID, "safe-terminated")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			if currentStatus == checkpoint.StatusFinished {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "finished"})
				closeConnection(state, &outputs, conn.ConnectionID, "already-finished")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			if currentStatus == checkpoint.StatusExpired {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "expired"})
				closeConnection(state, &outputs, conn.ConnectionID, "already-expired")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}

			var disconnectedSince *int64
			if hasLive {
				disconnectedSince = existingLive.DisconnectedAtMs
			} else {
				v := parseISOMilli(cp.CheckpointedAt)
				disconnectedSince = &v
			}
			if IsGraceExpired(disconnectedSince, nowMs, state.Config.GracePeriodMs) {
				safeTerminateSession(state, sessionID, "rebind-grace-expired", nowMs, &effects)
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "safe-terminated"})
				closeConnection(state, &outputs, conn.ConnectionID, "safe-terminated")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}

			leaseRec, leased := acquirePureLease(state.Leases, sessionID, state.NodeID, nowMs, state.Config.LeaseTtlMs)
			if !leased {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{
					Type:    "error",
					Code:    "LEASE_CONFLICT",
					Message: "Session lease is held by another active node.",
				})
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "overloaded"})
				closeConnection(state, &outputs, conn.ConnectionID, "lease-conflict")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			expMs := leaseRec.ExpiresAtMs
			effects = append(effects, ModelEffect{
				Type:        "acquire-lease",
				SessionID:   sessionID,
				OwnerNodeID: state.NodeID,
				ExpiresAtMs: &expMs,
			})

			cid := conn.ConnectionID
			var rebound LiveSession
			if hasLive {
				rebound = existingLive
				rebound.ConnectionID = &cid
				rebound.DisconnectedAtMs = nil
				rebound.CurrentQuestionShownAtMs = nowMs
			} else {
				var err error
				rebound, err = restoreSessionFromCheckpoint(cp, &cid, resumeTok, nowMs)
				if err != nil {
					emitMessage(&outputs, conn.ConnectionID, ServerMessage{
						Type:    "error",
						Code:    "INVALID_RESUME_TOKEN",
						Message: "Resume token does not match session.",
					})
					emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "start-rejected"})
					closeConnection(state, &outputs, conn.ConnectionID, "invalid-resume-token")
					return StepResult{State: state, Outputs: outputs, Effects: effects}
				}
			}

			if !rebound.FinalizedSent && IsSessionExpired(rebound.ExpiresAtMs, nowMs) {
				finalizeOnExpiry(state, rebound, nowMs, &outputs, &effects, "session-expired-on-resume")
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}

			putSession(state, rebound)
			conn.Phase = PhaseActive
			conn.SessionID = sessionID
			state.Connections[conn.ConnectionID] = conn

			nextCP := checkpointFromSession(rebound, nowMs)
			state.Checkpoints[sessionID] = nextCP
			effects = append(effects, ModelEffect{Type: "save-checkpoint", Checkpoint: &nextCP})

			emitMessage(&outputs, conn.ConnectionID, ServerMessage{
				Type:        "welcome",
				SessionID:   rebound.SessionID,
				ResumeToken: rebound.ResumeToken,
				ExpiresAt:   rebound.ExpiresAt,
				ItemCount:   len(rebound.Items),
			})
			if rebound.CurrentIndex < len(rebound.Items) {
				idx := rebound.CurrentIndex
				q := checkpoint.ToQuestionItem(rebound.Items[idx])
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "question", Index: &idx, Item: &q})
			}
			return StepResult{State: state, Outputs: outputs, Effects: effects}

		case "answer":
			if conn.Phase != PhaseActive || conn.SessionID == "" {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "error", Code: "NO_ACTIVE_SESSION", Message: "No active session on connection."})
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			sess, sOK := state.Sessions[conn.SessionID]
			if !sOK {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "error", Code: "SESSION_NOT_FOUND", Message: "Active session state not found."})
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}

			itemID, okItemID := rawMsg["itemId"].(string)
			rawChoice, hasChoice := rawMsg["choiceIndex"]
			var choicePtr *int64
			validChoice := hasChoice
			if hasChoice && rawChoice != nil {
				cVal, okInt := parseJSONInt(rawChoice)
				if !okInt {
					validChoice = false
				} else {
					choicePtr = &cVal
				}
			}
			clientSeq, okSeq := parseJSONInt(rawMsg["clientSeq"])
			if !okItemID || itemID == "" || !validChoice || !okSeq || clientSeq < 0 {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "error", Code: "INVALID_ANSWER", Message: "Malformed answer payload."})
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}

			if IsSessionExpired(sess.ExpiresAtMs, nowMs) {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "error", Code: "SESSION_EXPIRED", Message: "Session has expired."})
				if !sess.FinalizedSent {
					finalizeOnExpiry(state, sess, nowMs, &outputs, &effects, "session-expired")
				} else {
					emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "expired"})
					closeConnection(state, &outputs, conn.ConnectionID, "session-expired")
				}
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}

			if sess.FinalizedSent || sess.Status != checkpoint.StatusActive {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "error", Code: "SESSION_FINALIZING", Message: "Session is already finalizing."})
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}
			for _, answered := range sess.AnsweredItemIDs {
				if answered == itemID {
					emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "error", Code: "DUPLICATE_ANSWER", Message: "Item was already answered in this session."})
					return StepResult{State: state, Outputs: outputs, Effects: effects}
				}
			}
			if sess.CurrentIndex < 0 || sess.CurrentIndex >= len(sess.Items) || itemID != sess.Items[sess.CurrentIndex].ItemID {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "error", Code: "INVALID_ITEM", Message: "Item does not match current question."})
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}

			elapsedMs := nowMs - sess.CurrentQuestionShownAtMs
			if elapsedMs < 0 {
				elapsedMs = 0
			}
			nextEv, errCode, errMsg, appended := AppendEvidenceAnswer(sess.Evidence, checkpoint.FinalizeEvidenceAnswer{
				ItemID:        itemID,
				SelectedIndex: choicePtr,
				ElapsedMs:     elapsedMs,
			}, state.Config.MaxAnswers)
			if !appended {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "error", Code: errCode, Message: errMsg})
				return StepResult{State: state, Outputs: outputs, Effects: effects}
			}

			expectedItem := sess.Items[sess.CurrentIndex]
			scored := ScoreAnswer(expectedItem, choicePtr, sess.Combo)
			nextIndex := sess.CurrentIndex + 1
			isComplete := nextIndex >= len(sess.Items)

			sess.CurrentIndex = nextIndex
			sess.Combo = scored.ComboAfter
			sess.Score += scored.Points
			sess.Evidence = nextEv
			sess.AnsweredItemIDs = append(sess.AnsweredItemIDs, itemID)
			if isComplete {
				sess.Status = checkpoint.StatusFinalizing
				sess.FinalizedSent = true
			} else {
				sess.Status = checkpoint.StatusActive
			}
			sess.CurrentQuestionShownAtMs = nowMs
			seqCopy := clientSeq
			sess.LastClientSeq = &seqCopy
			putSession(state, sess)

			pts := scored.Points
			cmb := scored.ComboAfter
			adv := true
			emitMessage(&outputs, conn.ConnectionID, ServerMessage{
				Type:       "answer-result",
				ItemID:     itemID,
				Verdict:    scored.Verdict,
				Points:     &pts,
				ComboAfter: &cmb,
				Advisory:   &adv,
			})

			cp := checkpointFromSession(sess, nowMs)
			state.Checkpoints[sess.SessionID] = cp
			effects = append(effects, ModelEffect{Type: "save-checkpoint", Checkpoint: &cp})

			if !isComplete {
				idx := nextIndex
				q := checkpoint.ToQuestionItem(sess.Items[nextIndex])
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "question", Index: &idx, Item: &q})
			} else {
				emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "finalize-status", State: "pending_confirmation"})
				body := BuildFinalizeRequest(sess.SessionID, sess.Evidence, checkpoint.FormatISOMilli(nowMs))
				effects = append(effects, ModelEffect{Type: "finalize", SessionID: sess.SessionID, Body: &body})
			}
			return StepResult{State: state, Outputs: outputs, Effects: effects}

		case "leave":
			if conn.Phase == PhaseActive && conn.SessionID != "" {
				if sess, sOK := state.Sessions[conn.SessionID]; sOK && !sess.FinalizedSent && sess.Status == checkpoint.StatusActive {
					sess.Status = checkpoint.StatusFinalizing
					sess.FinalizedSent = true
					putSession(state, sess)
					cp := checkpointFromSession(sess, nowMs)
					state.Checkpoints[sess.SessionID] = cp
					effects = append(effects, ModelEffect{Type: "save-checkpoint", Checkpoint: &cp})
					emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "finalize-status", State: "pending_confirmation"})
					body := BuildFinalizeRequest(sess.SessionID, sess.Evidence, checkpoint.FormatISOMilli(nowMs))
					effects = append(effects, ModelEffect{Type: "finalize", SessionID: sess.SessionID, Body: &body})
				}
			}
			closeConnection(state, &outputs, conn.ConnectionID, "client-leave")
			return StepResult{State: state, Outputs: outputs, Effects: effects}

		default:
			emitMessage(&outputs, conn.ConnectionID, ServerMessage{Type: "terminated", Outcome: "protocol-error"})
			closeConnection(state, &outputs, conn.ConnectionID, "unknown-message-type:"+msgType)
			return StepResult{State: state, Outputs: outputs, Effects: effects}
		}
	}

	return StepResult{State: state, Outputs: outputs, Effects: effects}
}
