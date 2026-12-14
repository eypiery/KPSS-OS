/**
 * @fileoverview W12-S — Expiry, handshake deadline, and rebind grace helpers
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-8, D-W12-17; §4 "W12-S" tests 1, 6, 10).
 */

import type { ConnectionState, LiveSession } from "./types.js";

/** Mirrors `assertCanAnswerSession` in `services/game-api/src/domain/state-machine.ts`: `nowMs > expiresAtMs`. */
export function isSessionExpired(session: Pick<LiveSession, "expiresAtMs">, nowMs: number): boolean {
  return nowMs > session.expiresAtMs;
}

/** True iff a disconnected session has exceeded its rebind grace period. */
export function isGraceExpired(
  disconnectedAtMs: number | null,
  nowMs: number,
  gracePeriodMs: number,
): boolean {
  return disconnectedAtMs !== null && nowMs - disconnectedAtMs > gracePeriodMs;
}

/** True iff an unauthenticated connection failed to send `hello`/`resume` before the handshake deadline. */
export function isHandshakeTimedOut(
  connection: Pick<ConnectionState, "phase" | "openedAtMs">,
  nowMs: number,
  handshakeDeadlineMs: number,
): boolean {
  return connection.phase === "awaiting-handshake" && nowMs - connection.openedAtMs > handshakeDeadlineMs;
}
