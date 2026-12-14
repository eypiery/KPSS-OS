package session

// IsSessionExpired mirrors Game Core's assertCanAnswerSession (`nowMs > expiresAtMs`).
func IsSessionExpired(expiresAtMs, nowMs int64) bool {
	return nowMs > expiresAtMs
}

// IsGraceExpired reports whether a disconnected session exceeded its rebind grace period.
func IsGraceExpired(disconnectedAtMs *int64, nowMs, gracePeriodMs int64) bool {
	return disconnectedAtMs != nil && nowMs-*disconnectedAtMs > gracePeriodMs
}

// IsHandshakeTimedOut reports whether an awaiting-handshake connection exceeded handshakeDeadlineMs.
func IsHandshakeTimedOut(phase ConnectionPhase, openedAtMs, nowMs, handshakeDeadlineMs int64) bool {
	return phase == PhaseAwaitingHandshake && nowMs-openedAtMs > handshakeDeadlineMs
}
