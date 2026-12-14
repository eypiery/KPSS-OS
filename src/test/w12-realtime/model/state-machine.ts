/**
 * @fileoverview W12-S — Pure deterministic reference state machine for the realtime game session tier
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-3/7/8/17/18, §4 "W12-S" tests 1-10).
 *
 * Signature: `step(state, input, now, options?) -> { state, outputs, effects }`
 * Zero I/O, zero timers, zero randomness (time and token verifier are injected).
 */

import { isNodeAtCapacity } from "./caps.js";
import {
  createCheckpoint,
  restoreSessionFromCheckpoint,
  toQuestionItem,
  toServerItemsFromReserve,
} from "./checkpoint.js";
import { beginNodeDrain, isAcceptingNewSessions } from "./drain.js";
import {
  MAX_EVIDENCE_ANSWERS,
  appendEvidenceAnswer,
  buildFinalizeRequest,
  emptyEvidence,
  hashResumeToken,
  scoreAnswer,
} from "./evidence.js";
import { isGraceExpired, isHandshakeTimedOut, isSessionExpired } from "./expiry.js";
import { acquireLease, releaseLease } from "./lease.js";
import type {
  ConnectionState,
  GameCoreFinalizeScope,
  LiveSession,
  ModelConfig,
  ModelEffect,
  ModelInput,
  ModelOutput,
  NodeModelState,
  RealtimeGameCheckpoint,
  RealtimeGameHelloMessage,
  RealtimeGameResumeMessage,
  StepOptions,
  StepResult,
  TokenVerifier,
} from "./types.js";

export const DEFAULT_MODEL_CONFIG: Readonly<ModelConfig> = {
  nodeId: "node-1",
  perNodeCap: 100,
  handshakeDeadlineMs: 5000,
  gracePeriodMs: 30000,
  leaseTtlMs: 15000,
  maxAnswers: MAX_EVIDENCE_ANSWERS,
};

const FORBIDDEN_IDENTITY_KEYS = new Set([
  "userId",
  "user_id",
  "sub",
  "channel",
  "targetUserId",
  "participantId",
]);

/**
 * Default deterministic token verifier for pure tests & scenario golden generation.
 * Accepts `"valid:<sub>"` or `"sub:<sub>"`; rejects everything else.
 */
export const defaultTokenVerifier: TokenVerifier = (token: string) => {
  if (token.startsWith("valid:") && token.length > "valid:".length) {
    return { ok: true, sub: token.slice("valid:".length) };
  }
  if (token.startsWith("sub:") && token.length > "sub:".length) {
    return { ok: true, sub: token.slice("sub:".length) };
  }
  return { ok: false, code: "UNAUTHORIZED", message: "Bearer token rejected." };
};

export function createModelState(
  config: Partial<ModelConfig> = {},
  initialCheckpoints: readonly RealtimeGameCheckpoint[] = [],
): NodeModelState {
  const mergedConfig: ModelConfig = { ...DEFAULT_MODEL_CONFIG, ...config };
  const checkpoints: Record<string, RealtimeGameCheckpoint> = {};
  for (const cp of initialCheckpoints) {
    checkpoints[cp.sessionId] = cp;
  }
  return {
    nodeId: mergedConfig.nodeId,
    config: mergedConfig,
    draining: false,
    nextIdSeq: 1,
    connections: {},
    sessions: {},
    checkpoints,
    leases: {},
    tombstones: {},
    reserveRequests: {},
  };
}

function deterministicUuid(seq: number, kindPrefix: string): string {
  const hex = seq.toString(16).padStart(12, "0");
  return `00000000-0000-4000-${kindPrefix}-${hex}`;
}

function deterministicResumeToken(seq: number, sessionId: string): string {
  const compact = sessionId.replace(/-/g, "").slice(0, 16);
  return `rtok_${seq.toString(16).padStart(8, "0")}_${compact}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function containsForbiddenIdentityKey(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = containsForbiddenIdentityKey(item);
      if (hit) return hit;
    }
    return null;
  }
  if (!isRecord(value)) return null;
  for (const [k, v] of Object.entries(value)) {
    if (FORBIDDEN_IDENTITY_KEYS.has(k)) return k;
    const nested = containsForbiddenIdentityKey(v);
    if (nested) return nested;
  }
  return null;
}

function isValidScope(scope: unknown): scope is GameCoreFinalizeScope {
  if (!isRecord(scope)) return false;
  const keys = Object.keys(scope);
  if (!keys.every((k) => k === "mode" || k === "subjectSlug" || k === "topicSlug")) return false;
  if (scope.mode === "karisik") {
    return scope.subjectSlug === undefined && scope.topicSlug === undefined;
  }
  if (scope.mode === "ders") {
    return (
      typeof scope.subjectSlug === "string" &&
      scope.subjectSlug.length > 0 &&
      scope.topicSlug === undefined
    );
  }
  if (scope.mode === "konu") {
    return (
      typeof scope.subjectSlug === "string" &&
      scope.subjectSlug.length > 0 &&
      typeof scope.topicSlug === "string" &&
      scope.topicSlug.length > 0
    );
  }
  return false;
}

function isValidHello(msg: Record<string, unknown>): msg is Record<string, unknown> & RealtimeGameHelloMessage {
  if (msg.type !== "hello" || typeof msg.token !== "string" || msg.token.length === 0) return false;
  if (!isRecord(msg.start)) return false;
  if (msg.start.mode !== "hizli-tur") return false;
  return isValidScope(msg.start.scope);
}

function isValidResume(msg: Record<string, unknown>): msg is Record<string, unknown> & RealtimeGameResumeMessage {
  return (
    msg.type === "resume" &&
    typeof msg.token === "string" &&
    msg.token.length > 0 &&
    typeof msg.sessionId === "string" &&
    msg.sessionId.length > 0 &&
    typeof msg.resumeToken === "string" &&
    msg.resumeToken.length >= 16
  );
}

function cloneState(state: NodeModelState): NodeModelState {
  return {
    ...state,
    connections: { ...state.connections },
    sessions: { ...state.sessions },
    checkpoints: { ...state.checkpoints },
    leases: { ...state.leases },
    tombstones: { ...state.tombstones },
    reserveRequests: { ...state.reserveRequests },
  };
}

function closeConnection(
  state: NodeModelState,
  outputs: ModelOutput[],
  connectionId: string,
  reason: string,
): void {
  const existing = state.connections[connectionId];
  if (existing) {
    state.connections[connectionId] = { ...existing, phase: "closed" };
  }
  outputs.push({ connectionId, kind: "close", reason });
}

function emitMessage(
  outputs: ModelOutput[],
  connectionId: string,
  message: Extract<ModelOutput, { kind: "message" }>["message"],
): void {
  outputs.push({ connectionId, kind: "message", message });
}

function finalizeOnExpiry(
  state: NodeModelState,
  session: LiveSession,
  nowMs: number,
  outputs: ModelOutput[],
  effects: ModelEffect[],
  closeReason: string,
): void {
  const updated: LiveSession = {
    ...session,
    status: "expired",
    finalizedSent: true,
    connectionId: null,
  };
  state.sessions[session.sessionId] = updated;
  const cp = createCheckpoint(updated, nowMs);
  state.checkpoints[session.sessionId] = cp;
  effects.push({ type: "save-checkpoint", checkpoint: cp });

  const body = buildFinalizeRequest(session.sessionId, session.evidence, new Date(nowMs).toISOString());
  effects.push({ type: "finalize", sessionId: session.sessionId, body });

  state.leases = releaseLease(state.leases, session.sessionId, state.nodeId);
  effects.push({ type: "release-lease", sessionId: session.sessionId, ownerNodeId: state.nodeId });

  if (session.connectionId) {
    emitMessage(outputs, session.connectionId, { type: "finalize-status", state: "pending_confirmation" });
    emitMessage(outputs, session.connectionId, { type: "terminated", outcome: "expired" });
    closeConnection(state, outputs, session.connectionId, closeReason);
  }
}

function safeTerminateSession(
  state: NodeModelState,
  sessionId: string,
  reason: string,
  nowMs: number,
  effects: ModelEffect[],
): void {
  const existingSession = state.sessions[sessionId];
  if (existingSession) {
    const updated: LiveSession = {
      ...existingSession,
      status: "safe-terminated",
      connectionId: null,
    };
    state.sessions[sessionId] = updated;
    const cp = createCheckpoint(updated, nowMs);
    state.checkpoints[sessionId] = cp;
    effects.push({ type: "save-checkpoint", checkpoint: cp });
  } else if (state.checkpoints[sessionId]) {
    const cp: RealtimeGameCheckpoint = {
      ...state.checkpoints[sessionId]!,
      status: "safe-terminated",
      checkpointedAt: new Date(nowMs).toISOString(),
    };
    state.checkpoints[sessionId] = cp;
    effects.push({ type: "save-checkpoint", checkpoint: cp });
  }
  state.tombstones[sessionId] = { sessionId, reason, tombstonedAtMs: nowMs };
  effects.push({ type: "write-tombstone", sessionId, reason, tombstonedAtMs: nowMs });
  if (state.leases[sessionId]?.ownerNodeId === state.nodeId) {
    state.leases = releaseLease(state.leases, sessionId, state.nodeId);
    effects.push({ type: "release-lease", sessionId, ownerNodeId: state.nodeId });
  }
}

/**
 * Pure deterministic transition function for the Wave 12 realtime-game session model.
 */
export function step(
  prevState: NodeModelState,
  input: ModelInput,
  nowMs: number,
  options: StepOptions = {},
): StepResult {
  const verifyToken = options.verifyToken ?? defaultTokenVerifier;
  const state = cloneState(prevState);
  const outputs: ModelOutput[] = [];
  const effects: ModelEffect[] = [];

  if (input.type === "connect") {
    state.connections[input.connectionId] = {
      connectionId: input.connectionId,
      openedAtMs: nowMs,
      phase: "awaiting-handshake",
    };
    return { state, outputs, effects };
  }

  if (input.type === "drain") {
    return { state: beginNodeDrain(state), outputs, effects };
  }

  if (input.type === "disconnect") {
    const conn = state.connections[input.connectionId];
    if (conn) {
      if (conn.phase === "active" && conn.sessionId) {
        const session = state.sessions[conn.sessionId];
        if (session && session.status === "active") {
          const detached: LiveSession = {
            ...session,
            connectionId: null,
            disconnectedAtMs: nowMs,
          };
          state.sessions[session.sessionId] = detached;
          const cp = createCheckpoint(detached, nowMs);
          state.checkpoints[session.sessionId] = cp;
          effects.push({ type: "save-checkpoint", checkpoint: cp });
        }
      }
      state.connections[input.connectionId] = { ...conn, phase: "closed" };
    }
    return { state, outputs, effects };
  }

  if (input.type === "tick") {
    for (const conn of Object.values(state.connections)) {
      if (isHandshakeTimedOut(conn, nowMs, state.config.handshakeDeadlineMs)) {
        emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "protocol-error" });
        closeConnection(state, outputs, conn.connectionId, "handshake-timeout");
      }
    }
    for (const session of Object.values(state.sessions)) {
      if (session.status !== "active") continue;
      if (session.connectionId === null && isGraceExpired(session.disconnectedAtMs, nowMs, state.config.gracePeriodMs)) {
        safeTerminateSession(state, session.sessionId, "rebind-grace-expired", nowMs, effects);
      } else if (session.connectionId !== null && !session.finalizedSent && isSessionExpired(session, nowMs)) {
        finalizeOnExpiry(state, session, nowMs, outputs, effects, "session-expired");
      }
    }
    return { state, outputs, effects };
  }

  if (input.type === "reserve-response") {
    const conn = state.connections[input.connectionId];
    if (!conn || conn.phase !== "reserving" || conn.pendingHello?.reserveRequestId !== input.reserveRequestId) {
      // Idempotent guard: replayed reserve-response for an already-welcomed or closed connection emits nothing.
      return { state, outputs, effects };
    }
    const pending = conn.pendingHello;
    if (!input.ok) {
      emitMessage(outputs, conn.connectionId, {
        type: "error",
        code: input.failure?.code ?? "RESERVE_FAILED",
        message: input.failure?.message ?? "Session reservation failed.",
      });
      emitMessage(outputs, conn.connectionId, {
        type: "terminated",
        outcome: input.retryable ? "overloaded" : "start-rejected",
      });
      closeConnection(state, outputs, conn.connectionId, "reserve-rejected");
      return { state, outputs, effects };
    }

    const resp = input.response;
    const seq = state.nextIdSeq;
    state.nextIdSeq = seq + 1;
    const resumeToken = deterministicResumeToken(seq, resp.sessionId);
    const resumeTokenHash = hashResumeToken(resumeToken);
    const serverItems = toServerItemsFromReserve(resp.items);

    const leaseRes = acquireLease(
      state.leases,
      resp.sessionId,
      state.nodeId,
      nowMs,
      state.config.leaseTtlMs,
    );
    if (!leaseRes.ok) {
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "overloaded" });
      closeConnection(state, outputs, conn.connectionId, "lease-conflict");
      return { state, outputs, effects };
    }
    state.leases = leaseRes.leases;
    effects.push({
      type: "acquire-lease",
      sessionId: resp.sessionId,
      ownerNodeId: state.nodeId,
      expiresAtMs: leaseRes.lease.expiresAtMs,
    });

    const session: LiveSession = {
      sessionId: resp.sessionId,
      userId: pending.userId,
      mode: resp.mode,
      scope: { ...resp.scope },
      scopeLabel: resp.scopeLabel,
      resumeToken,
      resumeTokenHash,
      expiresAt: resp.expiresAt,
      expiresAtMs: Date.parse(resp.expiresAt),
      items: serverItems,
      currentIndex: 0,
      combo: 0,
      score: 0,
      evidence: emptyEvidence(),
      answeredItemIds: [],
      status: "active",
      connectionId: conn.connectionId,
      disconnectedAtMs: null,
      currentQuestionShownAtMs: nowMs,
      lastClientSeq: null,
      finalizedSent: false,
      finalizedConfirmed: false,
    };
    state.sessions[session.sessionId] = session;
    state.reserveRequests[input.reserveRequestId] = {
      ...state.reserveRequests[input.reserveRequestId]!,
      sessionId: session.sessionId,
    };
    state.connections[conn.connectionId] = {
      connectionId: conn.connectionId,
      openedAtMs: conn.openedAtMs,
      phase: "active",
      sessionId: session.sessionId,
    };

    const cp = createCheckpoint(session, nowMs);
    state.checkpoints[session.sessionId] = cp;
    effects.push({ type: "save-checkpoint", checkpoint: cp });

    emitMessage(outputs, conn.connectionId, {
      type: "welcome",
      sessionId: session.sessionId,
      resumeToken,
      expiresAt: session.expiresAt,
      itemCount: session.items.length,
    });
    emitMessage(outputs, conn.connectionId, {
      type: "question",
      index: 0,
      item: toQuestionItem(session.items[0]!),
    });
    return { state, outputs, effects };
  }

  if (input.type === "finalize-response") {
    const session = state.sessions[input.sessionId];
    if (!session) return { state, outputs, effects };
    if (input.ok) {
      const finished: LiveSession = {
        ...session,
        status: "finished",
        finalizedConfirmed: true,
      };
      state.sessions[session.sessionId] = finished;
      const cp = createCheckpoint(finished, nowMs);
      state.checkpoints[session.sessionId] = cp;
      effects.push({ type: "save-checkpoint", checkpoint: cp });

      if (state.leases[session.sessionId]?.ownerNodeId === state.nodeId) {
        state.leases = releaseLease(state.leases, session.sessionId, state.nodeId);
        effects.push({ type: "release-lease", sessionId: session.sessionId, ownerNodeId: state.nodeId });
      }
      if (session.connectionId && state.connections[session.connectionId]?.phase !== "closed") {
        emitMessage(outputs, session.connectionId, { type: "finalize-status", state: "confirmed" });
        emitMessage(outputs, session.connectionId, { type: "terminated", outcome: "finished" });
        closeConnection(state, outputs, session.connectionId, "finished");
      }
    } else if (!input.retryable) {
      const rejected: LiveSession = {
        ...session,
        finalizedConfirmed: false,
      };
      state.sessions[session.sessionId] = rejected;
      if (session.connectionId && state.connections[session.connectionId]?.phase !== "closed") {
        emitMessage(outputs, session.connectionId, { type: "finalize-status", state: "rejected" });
        emitMessage(outputs, session.connectionId, { type: "terminated", outcome: "finished" });
        closeConnection(state, outputs, session.connectionId, "finalize-rejected");
      }
    }
    return { state, outputs, effects };
  }

  // input.type === "client-message"
  const conn = state.connections[input.connectionId];
  if (!conn || conn.phase === "closed") {
    return { state, outputs, effects };
  }

  const rawMsg = input.message;
  if (!isRecord(rawMsg) || typeof rawMsg.type !== "string") {
    emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "protocol-error" });
    closeConnection(state, outputs, conn.connectionId, "malformed-client-message");
    return { state, outputs, effects };
  }

  // §RT14 / §SEC28.4: client messages must never carry identity/participant fields.
  const forbiddenKey = containsForbiddenIdentityKey(rawMsg);
  if (forbiddenKey !== null) {
    emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "protocol-error" });
    closeConnection(state, outputs, conn.connectionId, `forbidden-field:${forbiddenKey}`);
    return { state, outputs, effects };
  }

  if (rawMsg.type === "ping") {
    if (Object.keys(rawMsg).length !== 1) {
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "protocol-error" });
      closeConnection(state, outputs, conn.connectionId, "invalid-ping");
      return { state, outputs, effects };
    }
    emitMessage(outputs, conn.connectionId, { type: "pong" });
    return { state, outputs, effects };
  }

  if (rawMsg.type === "hello") {
    if (conn.phase !== "awaiting-handshake") {
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "protocol-error" });
      closeConnection(state, outputs, conn.connectionId, "unexpected-hello");
      return { state, outputs, effects };
    }
    if (!isValidHello(rawMsg)) {
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "protocol-error" });
      closeConnection(state, outputs, conn.connectionId, "invalid-hello");
      return { state, outputs, effects };
    }
    const verified = verifyToken(rawMsg.token, nowMs);
    if (!verified.ok) {
      emitMessage(outputs, conn.connectionId, {
        type: "error",
        code: verified.code,
        message: verified.message,
      });
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "start-rejected" });
      closeConnection(state, outputs, conn.connectionId, "unauthorized");
      return { state, outputs, effects };
    }
    if (!isAcceptingNewSessions(state)) {
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "draining" });
      closeConnection(state, outputs, conn.connectionId, "draining");
      return { state, outputs, effects };
    }
    if (isNodeAtCapacity(state)) {
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "overloaded" });
      closeConnection(state, outputs, conn.connectionId, "overloaded");
      return { state, outputs, effects };
    }

    const seq = state.nextIdSeq;
    state.nextIdSeq = seq + 1;
    const reserveRequestId = deterministicUuid(seq, "9000");

    const updatedConn: ConnectionState = {
      ...conn,
      phase: "reserving",
      pendingHello: {
        userId: verified.sub,
        reserveRequestId,
        start: { mode: rawMsg.start.mode, scope: { ...rawMsg.start.scope } },
      },
    };
    state.connections[conn.connectionId] = updatedConn;
    state.reserveRequests[reserveRequestId] = {
      userId: verified.sub,
      mode: rawMsg.start.mode,
      scope: { ...rawMsg.start.scope },
    };
    effects.push({
      type: "reserve",
      connectionId: conn.connectionId,
      userId: verified.sub,
      token: rawMsg.token,
      request: {
        reserveRequestId,
        mode: rawMsg.start.mode,
        scope: { ...rawMsg.start.scope },
      },
    });
    return { state, outputs, effects };
  }

  if (rawMsg.type === "resume") {
    if (conn.phase !== "awaiting-handshake" || !isValidResume(rawMsg)) {
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "protocol-error" });
      closeConnection(state, outputs, conn.connectionId, "invalid-resume");
      return { state, outputs, effects };
    }
    const verified = verifyToken(rawMsg.token, nowMs);
    if (!verified.ok) {
      emitMessage(outputs, conn.connectionId, {
        type: "error",
        code: verified.code,
        message: verified.message,
      });
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "start-rejected" });
      closeConnection(state, outputs, conn.connectionId, "unauthorized");
      return { state, outputs, effects };
    }

    const sessionId = rawMsg.sessionId;
    if (state.tombstones[sessionId]) {
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "safe-terminated" });
      closeConnection(state, outputs, conn.connectionId, "tombstoned");
      return { state, outputs, effects };
    }

    const existingLive = state.sessions[sessionId];
    const cp = state.checkpoints[sessionId];
    if (!cp && !existingLive) {
      // No checkpoint available (e.g. rebind past grace / lost volatile state) -> safe-terminated + tombstone, NO finalize.
      safeTerminateSession(state, sessionId, "missing-checkpoint-rebind", nowMs, effects);
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "safe-terminated" });
      closeConnection(state, outputs, conn.connectionId, "safe-terminated");
      return { state, outputs, effects };
    }

    const ownerUserId = existingLive?.userId ?? cp!.userId;
    if (verified.sub !== ownerUserId) {
      // §SEC28.4: identity mismatch terminates immediately with NO further output.
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "identity-mismatch" });
      closeConnection(state, outputs, conn.connectionId, "identity-mismatch");
      return { state, outputs, effects };
    }

    const expectedHash = existingLive?.resumeTokenHash ?? cp!.resumeTokenHash;
    if (hashResumeToken(rawMsg.resumeToken) !== expectedHash) {
      emitMessage(outputs, conn.connectionId, {
        type: "error",
        code: "INVALID_RESUME_TOKEN",
        message: "Resume token does not match session.",
      });
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "start-rejected" });
      closeConnection(state, outputs, conn.connectionId, "invalid-resume-token");
      return { state, outputs, effects };
    }

    const currentStatus = existingLive?.status ?? cp!.status;
    if (currentStatus === "safe-terminated") {
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "safe-terminated" });
      closeConnection(state, outputs, conn.connectionId, "safe-terminated");
      return { state, outputs, effects };
    }
    if (currentStatus === "finished") {
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "finished" });
      closeConnection(state, outputs, conn.connectionId, "already-finished");
      return { state, outputs, effects };
    }
    if (currentStatus === "expired") {
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "expired" });
      closeConnection(state, outputs, conn.connectionId, "already-expired");
      return { state, outputs, effects };
    }

    const disconnectedSince = existingLive ? existingLive.disconnectedAtMs : Date.parse(cp!.checkpointedAt);
    if (isGraceExpired(disconnectedSince, nowMs, state.config.gracePeriodMs)) {
      safeTerminateSession(state, sessionId, "rebind-grace-expired", nowMs, effects);
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "safe-terminated" });
      closeConnection(state, outputs, conn.connectionId, "safe-terminated");
      return { state, outputs, effects };
    }

    const leaseRes = acquireLease(state.leases, sessionId, state.nodeId, nowMs, state.config.leaseTtlMs);
    if (!leaseRes.ok) {
      emitMessage(outputs, conn.connectionId, {
        type: "error",
        code: "LEASE_CONFLICT",
        message: "Session lease is held by another active node.",
      });
      emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "overloaded" });
      closeConnection(state, outputs, conn.connectionId, "lease-conflict");
      return { state, outputs, effects };
    }
    state.leases = leaseRes.leases;
    effects.push({
      type: "acquire-lease",
      sessionId,
      ownerNodeId: state.nodeId,
      expiresAtMs: leaseRes.lease.expiresAtMs,
    });

    const reboundSession: LiveSession = existingLive
      ? {
          ...existingLive,
          connectionId: conn.connectionId,
          disconnectedAtMs: null,
          currentQuestionShownAtMs: nowMs,
        }
      : restoreSessionFromCheckpoint(cp!, {
          connectionId: conn.connectionId,
          resumeToken: rawMsg.resumeToken,
          nowMs,
        });

    if (!reboundSession.finalizedSent && isSessionExpired(reboundSession, nowMs)) {
      finalizeOnExpiry(state, reboundSession, nowMs, outputs, effects, "session-expired-on-resume");
      return { state, outputs, effects };
    }

    state.sessions[sessionId] = reboundSession;
    state.connections[conn.connectionId] = {
      ...conn,
      phase: "active",
      sessionId,
    };

    const nextCp = createCheckpoint(reboundSession, nowMs);
    state.checkpoints[sessionId] = nextCp;
    effects.push({ type: "save-checkpoint", checkpoint: nextCp });

    emitMessage(outputs, conn.connectionId, {
      type: "welcome",
      sessionId: reboundSession.sessionId,
      resumeToken: reboundSession.resumeToken,
      expiresAt: reboundSession.expiresAt,
      itemCount: reboundSession.items.length,
    });
    if (reboundSession.currentIndex < reboundSession.items.length) {
      emitMessage(outputs, conn.connectionId, {
        type: "question",
        index: reboundSession.currentIndex,
        item: toQuestionItem(reboundSession.items[reboundSession.currentIndex]!),
      });
    }
    return { state, outputs, effects };
  }

  if (rawMsg.type === "answer") {
    if (conn.phase !== "active" || !conn.sessionId) {
      emitMessage(outputs, conn.connectionId, {
        type: "error",
        code: "NO_ACTIVE_SESSION",
        message: "No active session on connection.",
      });
      return { state, outputs, effects };
    }
    const session = state.sessions[conn.sessionId];
    if (!session) {
      emitMessage(outputs, conn.connectionId, {
        type: "error",
        code: "SESSION_NOT_FOUND",
        message: "Active session state not found.",
      });
      return { state, outputs, effects };
    }

    if (
      typeof rawMsg.itemId !== "string" ||
      rawMsg.itemId.length === 0 ||
      (rawMsg.choiceIndex !== null &&
        (typeof rawMsg.choiceIndex !== "number" || !Number.isInteger(rawMsg.choiceIndex))) ||
      typeof rawMsg.clientSeq !== "number" ||
      !Number.isInteger(rawMsg.clientSeq) ||
      rawMsg.clientSeq < 0
    ) {
      emitMessage(outputs, conn.connectionId, {
        type: "error",
        code: "INVALID_ANSWER",
        message: "Malformed answer payload.",
      });
      return { state, outputs, effects };
    }

    // D-W12-17: live-session expiry refuses further answers, emits ONE finalize with accepted evidence, then terminated{expired}.
    if (isSessionExpired(session, nowMs)) {
      emitMessage(outputs, conn.connectionId, {
        type: "error",
        code: "SESSION_EXPIRED",
        message: "Session has expired.",
      });
      if (!session.finalizedSent) {
        finalizeOnExpiry(state, session, nowMs, outputs, effects, "session-expired");
      } else {
        emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "expired" });
        closeConnection(state, outputs, conn.connectionId, "session-expired");
      }
      return { state, outputs, effects };
    }

    if (session.finalizedSent || session.status !== "active") {
      emitMessage(outputs, conn.connectionId, {
        type: "error",
        code: "SESSION_FINALIZING",
        message: "Session is already finalizing.",
      });
      return { state, outputs, effects };
    }

    if (session.answeredItemIds.includes(rawMsg.itemId)) {
      emitMessage(outputs, conn.connectionId, {
        type: "error",
        code: "DUPLICATE_ANSWER",
        message: "Item was already answered in this session.",
      });
      return { state, outputs, effects };
    }

    const expectedItem = session.items[session.currentIndex];
    if (!expectedItem || rawMsg.itemId !== expectedItem.itemId) {
      emitMessage(outputs, conn.connectionId, {
        type: "error",
        code: "INVALID_ITEM",
        message: "Item does not match current question.",
      });
      return { state, outputs, effects };
    }

    const elapsedMs = Math.max(0, nowMs - session.currentQuestionShownAtMs);
    const appendRes = appendEvidenceAnswer(
      session.evidence,
      {
        itemId: rawMsg.itemId,
        selectedIndex: rawMsg.choiceIndex,
        elapsedMs,
      },
      state.config.maxAnswers,
    );
    if (!appendRes.ok) {
      emitMessage(outputs, conn.connectionId, {
        type: "error",
        code: appendRes.code,
        message: appendRes.message,
      });
      return { state, outputs, effects };
    }

    const scored = scoreAnswer(expectedItem, rawMsg.choiceIndex, session.combo);
    const nextIndex = session.currentIndex + 1;
    const isComplete = nextIndex >= session.items.length;

    const updatedSession: LiveSession = {
      ...session,
      currentIndex: nextIndex,
      combo: scored.comboAfter,
      score: session.score + scored.points,
      evidence: appendRes.evidence,
      answeredItemIds: [...session.answeredItemIds, rawMsg.itemId],
      status: isComplete ? "finalizing" : "active",
      currentQuestionShownAtMs: nowMs,
      lastClientSeq: rawMsg.clientSeq,
      finalizedSent: isComplete,
    };
    state.sessions[session.sessionId] = updatedSession;

    emitMessage(outputs, conn.connectionId, {
      type: "answer-result",
      itemId: rawMsg.itemId,
      verdict: scored.verdict,
      points: scored.points,
      comboAfter: scored.comboAfter,
      advisory: true,
    });

    const cp = createCheckpoint(updatedSession, nowMs);
    state.checkpoints[session.sessionId] = cp;
    effects.push({ type: "save-checkpoint", checkpoint: cp });

    if (!isComplete) {
      emitMessage(outputs, conn.connectionId, {
        type: "question",
        index: nextIndex,
        item: toQuestionItem(updatedSession.items[nextIndex]!),
      });
    } else {
      emitMessage(outputs, conn.connectionId, {
        type: "finalize-status",
        state: "pending_confirmation",
      });
      effects.push({
        type: "finalize",
        sessionId: updatedSession.sessionId,
        body: buildFinalizeRequest(
          updatedSession.sessionId,
          updatedSession.evidence,
          new Date(nowMs).toISOString(),
        ),
      });
    }
    return { state, outputs, effects };
  }

  if (rawMsg.type === "leave") {
    if (conn.phase === "active" && conn.sessionId) {
      const session = state.sessions[conn.sessionId];
      if (session && !session.finalizedSent && session.status === "active") {
        const finalizing: LiveSession = {
          ...session,
          status: "finalizing",
          finalizedSent: true,
        };
        state.sessions[session.sessionId] = finalizing;
        const cp = createCheckpoint(finalizing, nowMs);
        state.checkpoints[session.sessionId] = cp;
        effects.push({ type: "save-checkpoint", checkpoint: cp });
        emitMessage(outputs, conn.connectionId, {
          type: "finalize-status",
          state: "pending_confirmation",
        });
        effects.push({
          type: "finalize",
          sessionId: session.sessionId,
          body: buildFinalizeRequest(session.sessionId, session.evidence, new Date(nowMs).toISOString()),
        });
      }
    }
    closeConnection(state, outputs, conn.connectionId, "client-leave");
    return { state, outputs, effects };
  }

  emitMessage(outputs, conn.connectionId, { type: "terminated", outcome: "protocol-error" });
  closeConnection(state, outputs, conn.connectionId, `unknown-message-type:${rawMsg.type}`);
  return { state, outputs, effects };
}
