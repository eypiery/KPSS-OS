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
