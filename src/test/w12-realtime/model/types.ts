/**
 * @fileoverview W12-S — Hand-written TypeScript types for the pure realtime-game reference model
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-5/7/8/17/18, §4 "W12-S").
 *
 * Derived directly from W12-C(a)'s JSON Schema files:
 *   - `contracts/schema/shared/realtime-game-protocol.v1.json`
 *   - `contracts/schema/commands/game-core.reserve-realtime-session.v1.json`
 *   - `contracts/schema/commands/game-core.finalize-session.v1.json`
 *
 * Intentionally independent of `@kpss/contracts/generated` so `generated-parity.test.ts` can verify
 * two-way structural assignability against the codegen output once C(b) regenerates.
 */

// ---------------------------------------------------------------------------------------------------------------------
// Game Core shared primitives (game-core.finalize-session.v1.json)
// ---------------------------------------------------------------------------------------------------------------------

export type GameCoreGameMode = "hizli-tur";
export type GameCoreScopeMode = "karisik" | "ders" | "konu";

export interface GameCoreFinalizeScope {
  mode: GameCoreScopeMode;
  subjectSlug?: string;
  topicSlug?: string;
}

export type GameCoreFinalizeSessionSource = "user-finish" | "realtime-game";

export interface GameCoreFinalizeEvidenceAnswer {
  itemId: string;
  selectedIndex: number | null;
  elapsedMs: number;
}

export interface GameCoreFinalizeEvidence {
  answers: GameCoreFinalizeEvidenceAnswer[];
}

export interface GameCoreFinalizeSessionRequest {
  sessionId: string;
  finalizationVersion: number;
  source: GameCoreFinalizeSessionSource;
  evidence: GameCoreFinalizeEvidence;
  requestedAt: string;
}

// ---------------------------------------------------------------------------------------------------------------------
// Protocol shared enums (realtime-game-protocol.v1.json)
// ---------------------------------------------------------------------------------------------------------------------

export type RealtimeGameAnswerShape = "yil" | "tarih" | "sayi" | "metin";
export type RealtimeGameAnswerVerdict = "right" | "wrong" | "timeout";
export type RealtimeGameFinalizeState = "pending_confirmation" | "confirmed" | "rejected";
export type RealtimeGameTerminationOutcome =
  | "finished"
  | "expired"
  | "safe-terminated"
  | "identity-mismatch"
  | "start-rejected"
  | "overloaded"
  | "draining"
  | "protocol-error";
export type RealtimeGameCheckpointStatus =
  | "active"
  | "finalizing"
  | "safe-terminated"
  | "finished"
  | "expired";

// ---------------------------------------------------------------------------------------------------------------------
// Protocol messages: client -> server (realtime-game-protocol.v1.json)
// ---------------------------------------------------------------------------------------------------------------------

export interface RealtimeGameHelloStart {
  mode: GameCoreGameMode;
  scope: GameCoreFinalizeScope;
}

export interface RealtimeGameHelloMessage {
  type: "hello";
  token: string;
  start: RealtimeGameHelloStart;
}

export interface RealtimeGameResumeMessage {
  type: "resume";
  token: string;
  sessionId: string;
  resumeToken: string;
}

export interface RealtimeGameAnswerMessage {
  type: "answer";
  itemId: string;
  choiceIndex: number | null;
  clientSeq: number;
}

export interface RealtimeGameLeaveMessage {
  type: "leave";
}

export interface RealtimeGamePingMessage {
  type: "ping";
}

export type RealtimeGameClientMessage =
  | RealtimeGameHelloMessage
  | RealtimeGameResumeMessage
  | RealtimeGameAnswerMessage
  | RealtimeGameLeaveMessage
  | RealtimeGamePingMessage;

// ---------------------------------------------------------------------------------------------------------------------
// Protocol messages: server -> client & server-only items/checkpoints
// ---------------------------------------------------------------------------------------------------------------------

export interface RealtimeGameWelcomeMessage {
  type: "welcome";
  sessionId: string;
  resumeToken: string;
  expiresAt: string;
  itemCount: number;
}

export interface RealtimeGameQuestionItem {
  itemId: string;
  questionId?: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  options: string[];
  shape: RealtimeGameAnswerShape;
  timeLimitMs: number;
  href: string;
}

export interface RealtimeGameQuestionMessage {
  type: "question";
  index: number;
  item: RealtimeGameQuestionItem;
}

export interface RealtimeGameAnswerResultMessage {
  type: "answer-result";
  itemId: string;
  verdict: RealtimeGameAnswerVerdict;
  points: number;
  comboAfter: number;
  advisory: true;
}

export interface RealtimeGameFinalizeStatusMessage {
  type: "finalize-status";
  state: RealtimeGameFinalizeState;
}

export interface RealtimeGameTerminatedMessage {
  type: "terminated";
  outcome: RealtimeGameTerminationOutcome;
}

export interface RealtimeGameErrorMessage {
  type: "error";
  code: string;
  message: string;
}

export interface RealtimeGamePongMessage {
  type: "pong";
}

export type RealtimeGameServerMessage =
  | RealtimeGameWelcomeMessage
  | RealtimeGameQuestionMessage
  | RealtimeGameAnswerResultMessage
  | RealtimeGameFinalizeStatusMessage
  | RealtimeGameTerminatedMessage
  | RealtimeGameErrorMessage
  | RealtimeGamePongMessage;

export interface RealtimeGameServerItem {
  itemId: string;
  questionId?: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  shape: RealtimeGameAnswerShape;
  timeLimitMs: number;
  href: string;
}

export interface RealtimeGameCheckpoint {
  sessionId: string;
  userId: string;
  mode: GameCoreGameMode;
  scope: GameCoreFinalizeScope;
  scopeLabel: string;
  resumeTokenHash: string;
  expiresAt: string;
  checkpointedAt: string;
  currentIndex: number;
  combo: number;
  score: number;
  items: RealtimeGameServerItem[];
  evidence: GameCoreFinalizeEvidence;
  status: RealtimeGameCheckpointStatus;
}

// ---------------------------------------------------------------------------------------------------------------------
// Reserve command types (game-core.reserve-realtime-session.v1.json)
// ---------------------------------------------------------------------------------------------------------------------

export interface GameCoreReserveRealtimeSessionRequest {
  reserveRequestId: string;
  mode: GameCoreGameMode;
  scope: GameCoreFinalizeScope;
}

export interface GameCoreReserveRealtimeSessionAnswerKey {
  correctIndex: number;
}

export interface GameCoreReserveRealtimeSessionItem {
  itemId: string;
  questionId?: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  options: string[];
  shape: RealtimeGameAnswerShape;
  timeLimitMs: number;
  href: string;
  serverAnswerKey: GameCoreReserveRealtimeSessionAnswerKey;
}

export interface GameCoreReserveRealtimeSessionResponse {
  sessionId: string;
  expiresAt: string;
  mode: GameCoreGameMode;
  scope: GameCoreFinalizeScope;
  scopeLabel: string;
  items: GameCoreReserveRealtimeSessionItem[];
}

export type GameCoreReserveRealtimeSessionFailureCode =
  | "RESERVE_CONFLICT"
  | "RESERVE_INVALID"
  | "INSUFFICIENT_QUESTIONS";

export interface GameCoreReserveRealtimeSessionFailure {
  code: GameCoreReserveRealtimeSessionFailureCode;
  message: string;
}

// ---------------------------------------------------------------------------------------------------------------------
// Pure state machine model types
// ---------------------------------------------------------------------------------------------------------------------

export type VerifiedTokenResult =
  | { ok: true; sub: string }
  | { ok: false; code: string; message: string };

export type TokenVerifier = (token: string, nowMs: number) => VerifiedTokenResult;

export interface ModelConfig {
  nodeId: string;
  perNodeCap: number;
  handshakeDeadlineMs: number;
  gracePeriodMs: number;
  leaseTtlMs: number;
  maxAnswers: number;
}

export type ConnectionPhase = "awaiting-handshake" | "reserving" | "active" | "closed";

export interface PendingHello {
  userId: string;
  reserveRequestId: string;
  start: RealtimeGameHelloStart;
}

export interface ConnectionState {
  connectionId: string;
  openedAtMs: number;
  phase: ConnectionPhase;
  sessionId?: string;
  pendingHello?: PendingHello;
}

export interface LiveSession {
  sessionId: string;
  userId: string;
  mode: GameCoreGameMode;
  scope: GameCoreFinalizeScope;
  scopeLabel: string;
  resumeToken: string;
  resumeTokenHash: string;
  expiresAt: string;
  expiresAtMs: number;
  items: RealtimeGameServerItem[];
  currentIndex: number;
  combo: number;
  score: number;
  evidence: GameCoreFinalizeEvidence;
  answeredItemIds: string[];
  status: RealtimeGameCheckpointStatus;
  connectionId: string | null;
  disconnectedAtMs: number | null;
  currentQuestionShownAtMs: number;
  lastClientSeq: number | null;
  finalizedSent: boolean;
  finalizedConfirmed: boolean;
}

export interface LeaseRecord {
  sessionId: string;
  ownerNodeId: string;
  acquiredAtMs: number;
  expiresAtMs: number;
}

export interface TombstoneRecord {
  sessionId: string;
  reason: string;
  tombstonedAtMs: number;
}

export interface ReserveTrackingRecord {
  userId: string;
  mode: GameCoreGameMode;
  scope: GameCoreFinalizeScope;
  sessionId?: string;
}

export interface NodeModelState {
  nodeId: string;
  config: ModelConfig;
  draining: boolean;
  nextIdSeq: number;
  connections: Record<string, ConnectionState>;
  sessions: Record<string, LiveSession>;
  checkpoints: Record<string, RealtimeGameCheckpoint>;
  leases: Record<string, LeaseRecord>;
  tombstones: Record<string, TombstoneRecord>;
  reserveRequests: Record<string, ReserveTrackingRecord>;
}

export type ModelInput =
  | { type: "connect"; connectionId: string }
  | { type: "client-message"; connectionId: string; message: unknown }
  | { type: "disconnect"; connectionId: string }
  | { type: "tick" }
  | {
      type: "reserve-response";
      connectionId: string;
      reserveRequestId: string;
      ok: true;
      response: GameCoreReserveRealtimeSessionResponse;
    }
  | {
      type: "reserve-response";
      connectionId: string;
      reserveRequestId: string;
      ok: false;
      retryable: boolean;
      failure?: GameCoreReserveRealtimeSessionFailure;
    }
  | {
      type: "finalize-response";
      sessionId: string;
      ok: true;
      status: "COMMITTED" | "ALREADY_COMMITTED";
    }
  | {
      type: "finalize-response";
      sessionId: string;
      ok: false;
      retryable: boolean;
      code?: string;
    }
  | { type: "drain" };

export type ModelOutput =
  | { connectionId: string; kind: "message"; message: RealtimeGameServerMessage }
  | { connectionId: string; kind: "close"; reason: string };

export type ModelEffect =
  | {
      type: "reserve";
      connectionId: string;
      userId: string;
      token: string;
      request: GameCoreReserveRealtimeSessionRequest;
    }
  | {
      type: "finalize";
      sessionId: string;
      body: GameCoreFinalizeSessionRequest;
    }
  | {
      type: "save-checkpoint";
      checkpoint: RealtimeGameCheckpoint;
    }
  | {
      type: "write-tombstone";
      sessionId: string;
      reason: string;
      tombstonedAtMs: number;
    }
  | {
      type: "acquire-lease";
      sessionId: string;
      ownerNodeId: string;
      expiresAtMs: number;
    }
  | {
      type: "release-lease";
      sessionId: string;
      ownerNodeId: string;
    };

export interface StepOptions {
  verifyToken?: TokenVerifier;
}

export interface StepResult {
  state: NodeModelState;
  outputs: ModelOutput[];
  effects: ModelEffect[];
}
