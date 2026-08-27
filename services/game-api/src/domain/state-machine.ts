/**
 * @fileoverview Session state machine and transition rules.
 * Enforces lifecycle invariants: created -> active -> completed/abandoned/expired.
 */

import type { SessionStatus } from "@kpss/contracts";
import {
  createBadRequestError,
  createConflictError,
  createNotFoundError,
} from "@kpss/contracts";
import type { ServerGameSession } from "./types.js";

const VALID_TRANSITIONS: Record<SessionStatus, SessionStatus[]> = {
  created: ["active", "abandoned", "expired"],
  active: ["completed", "abandoned", "expired"],
  completed: [], // Terminal
  abandoned: [], // Terminal
  expired: [],   // Terminal
};

/**
 * Checks whether a lifecycle status transition is legal.
 */
export function canTransition(current: SessionStatus, target: SessionStatus): boolean {
  if (current === target) return true;
  const allowed = VALID_TRANSITIONS[current];
  return allowed ? allowed.includes(target) : false;
}

/**
 * Validates that a session can legally accept an answer for the given item.
 * Throws RFC 7807 ServiceError on invalid state or duplicate submissions.
 */
export function assertCanAnswerSession(
  session: ServerGameSession,
  itemId: string,
  requestId?: string
): void {
  if (session.status === "completed") {
    throw createConflictError("Cannot answer questions in a completed session", requestId);
  }

  if (session.status === "abandoned" || session.status === "expired") {
    throw createBadRequestError(`Cannot answer questions in ${session.status} session`, requestId);
  }

  if (Date.now() > session.expiresAt.getTime()) {
    throw createBadRequestError("Session has expired", requestId);
  }

  const itemExists = session.items.some((item) => item.id === itemId);
  if (!itemExists) {
    throw createNotFoundError(`Item '${itemId}' not found in session`, requestId);
  }

  if (session.answers.has(itemId)) {
    throw createConflictError(`Item '${itemId}' has already been answered in this session`, requestId);
  }
}
