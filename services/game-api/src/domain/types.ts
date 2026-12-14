/**
 * @fileoverview Authoritative server-side domain entities for Game Service.
 * Security Invariant: Server is the sole authority for correctness, scores, combos, and outcomes.
 */

import type {
  GameMode,
  SessionStatus,
  AnswerShape,
  ItemExplanation,
  GameScope,
  GameResultDto,
} from "@kpss/contracts";

export interface ServerGameItem {
  id: string;
  questionId?: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  shape: AnswerShape;
  explanation: ItemExplanation;
  timeLimitMs: number;
  href: string;
}

export interface ServerGameAnswer {
  itemId: string;
  selectedIndex: number | null;
  isCorrect: boolean;
  points: number;
  comboAfter: number;
  elapsedMs: number;
  answeredAt: Date;
  idempotencyKey?: string;
}

/** W12-G — single authoritative owner per session (D-W12-4). Absent ≡ "user". */
export type SessionAuthority = "user" | "realtime";

export interface ServerGameSession {
  id: string;
  userId: string;
  mode: GameMode;
  scope: GameScope;
  scopeLabel: string;
  status: SessionStatus;
  items: ServerGameItem[];
  answers: Map<string, ServerGameAnswer>;
  createdAt: Date;
  expiresAt: Date;
  completedAt?: Date;
  idempotencyKeys: Set<string>;
  /** W12-G — optional for backward compatibility with W11 fixtures; absent ≡ "user". */
  authority?: SessionAuthority;
  /** W12-G — idempotency key for realtime session reservation (D-W12-5). */
  reserveRequestId?: string;
}

export interface ServerGameResultSummary {
  correctCount: number;
  wrongCount: number;
  accuracy: number;
  bestCombo: number;
  basePoints: number;
  comboPoints: number;
  perfectBonus: number;
  totalScore: number;
  isPerfect: boolean;
}

export type ServerGameResult = GameResultDto;

/** W11-G — the provenance of a finalization (`game-core.finalize-session` v1 `source`). */
export type FinalizationSource = "user-finish" | "realtime-game";

/**
 * W11-G — one committed finalization (`game_session_finalizations` row). There is at most one per session: the first
 * commit wins and every later command is compared against it (D-W11-13).
 */
export interface FinalizationRecord {
  sessionId: string;
  finalizationVersion: number;
  /** sha256 hex over the order-preserving canonical JSON of the evidence. */
  evidenceDigest: string;
  source: FinalizationSource;
  committedAt: Date;
}
