/**
 * @fileoverview W12-S — Pure session lease model (WAVE12_EXECUTION_BRIEF §2 D-W12-21).
 *
 * Models exclusive per-session lease ownership with expiry-based takeover.
 */

import type { LeaseRecord } from "./types.js";

export type AcquireLeaseResult =
  | { ok: true; leases: Record<string, LeaseRecord>; lease: LeaseRecord }
  | { ok: false; heldBy: string; expiresAtMs: number };

/** Attempts to acquire or renew an exclusive lease for `sessionId` on `ownerNodeId`. */
export function acquireLease(
  leases: Readonly<Record<string, LeaseRecord>>,
  sessionId: string,
  ownerNodeId: string,
  nowMs: number,
  ttlMs: number,
): AcquireLeaseResult {
  const existing = leases[sessionId];
  if (existing && existing.ownerNodeId !== ownerNodeId && nowMs < existing.expiresAtMs) {
    return {
      ok: false,
      heldBy: existing.ownerNodeId,
      expiresAtMs: existing.expiresAtMs,
    };
  }
  const lease: LeaseRecord = {
    sessionId,
    ownerNodeId,
    acquiredAtMs: nowMs,
    expiresAtMs: nowMs + ttlMs,
  };
  return {
    ok: true,
    leases: { ...leases, [sessionId]: lease },
    lease,
  };
}

/** Releases a lease only if `ownerNodeId` currently holds it. */
export function releaseLease(
  leases: Readonly<Record<string, LeaseRecord>>,
  sessionId: string,
  ownerNodeId: string,
): Record<string, LeaseRecord> {
  const existing = leases[sessionId];
  if (!existing || existing.ownerNodeId !== ownerNodeId) {
    return { ...leases };
  }
  const next = { ...leases };
  delete next[sessionId];
  return next;
}

/** True iff `ownerNodeId` holds a non-expired lease for `sessionId` at `nowMs`. */
export function isLeaseHeldBy(
  leases: Readonly<Record<string, LeaseRecord>>,
  sessionId: string,
  ownerNodeId: string,
  nowMs: number,
): boolean {
  const existing = leases[sessionId];
  return existing !== undefined && existing.ownerNodeId === ownerNodeId && nowMs < existing.expiresAtMs;
}
