/**
 * @fileoverview Game domain public DTO contracts, session models, and event schemas.
 * Server-authoritative contract for KPSS-OS Game Service (Hızlı Tur and future game modes).
 */

export interface GameMetaDto {
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
}

export type HealthStatus = "ok" | "degraded" | "unhealthy";

export interface ComponentHealthCheck {
  status: "ok" | "failed" | "not_configured";
  latencyMs?: number;
  message?: string;
}

export interface GameHealthResponse {
  status: HealthStatus;
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  checks?: Record<string, ComponentHealthCheck>;
}

// ==========================================
// GAME DOMAIN ENUMS & SCOPES
// ==========================================

export type GameMode = "hizli-tur";

export type SessionStatus = "created" | "active" | "completed" | "abandoned" | "expired";

export type AnswerShape = "yil" | "tarih" | "sayi" | "metin";

export type ItemExplanationKind = "hata" | "kural";

export interface ItemExplanation {
  kind: ItemExplanationKind;
  text: string;
}

export type GameScope =
  | { mode: "karisik" }
  | { mode: "ders"; subjectSlug: string }
  | { mode: "konu"; subjectSlug: string; topicSlug: string };

// ==========================================
// CLIENT-FACING QUESTION & ITEM DTOS
// (SECURITY: Correct answers are NEVER leaked to client in question delivery)
// ==========================================

export interface GameSessionItemDto {
  itemId: string;
  questionId?: string;
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sectionTitle: string;
  prompt: string;
  options: string[];
  shape: AnswerShape;
  timeLimitMs: number;
  href: string;
}

// ==========================================
// SESSION LIFECYCLE REQUESTS & RESPONSES
// ==========================================

export interface StartGameSessionRequest {
  mode?: GameMode;
  scope: GameScope;
  idempotencyKey?: string;
}

export interface StartGameSessionResponse {
  sessionId: string;
  status: SessionStatus;
  mode: GameMode;
  scope: GameScope;
  scopeLabel: string;
  itemCount: number;
  items: GameSessionItemDto[];
  createdAt: string;
  expiresAt: string;
}

export interface SubmitGameAnswerRequest {
  itemId: string;
  selectedIndex: number | null;
  elapsedMs: number;
  clientTimestamp?: string;
  idempotencyKey?: string;
}

export interface SubmitGameAnswerResponse {
  sessionId: string;
  itemId: string;
  isCorrect: boolean;
  correctIndex: number;
  explanation: ItemExplanation;
  pointsAwarded: number;
  comboAfter: number;
  currentTotalScore: number;
  answeredCount: number;
  totalCount: number;
  isSessionFinished: boolean;
}

export interface FinishGameSessionRequest {
  idempotencyKey?: string;
}

export interface GameResultDto {
  sessionId: string;
  userId: string;
  mode: GameMode;
  scope: GameScope;
  correctCount: number;
  wrongCount: number;
  accuracy: number;
  bestCombo: number;
  basePoints: number;
  comboPoints: number;
  perfectBonus: number;
  totalScore: number;
  isPerfect: boolean;
  durationMs: number;
  createdAt: string;
}

export interface FinishGameSessionResponse {
  sessionId: string;
  status: SessionStatus;
  result: GameResultDto;
  completedAt: string;
}

export interface GetGameSessionResponse {
  sessionId: string;
  status: SessionStatus;
  mode: GameMode;
  scope: GameScope;
  scopeLabel: string;
  answeredCount: number;
  totalCount: number;
  currentScore: number;
  currentCombo: number;
  result?: GameResultDto;
  createdAt: string;
  completedAt?: string;
}

// ==========================================
// DOMAIN EVENT PAYLOADS
// ==========================================

export interface GameSessionStartedEventPayload {
  sessionId: string;
  userId: string;
  mode: GameMode;
  scope: GameScope;
  itemCount: number;
  startedAt: string;
}

export interface GameAnswerRecordedEventPayload {
  sessionId: string;
  userId: string;
  itemId: string;
  isCorrect: boolean;
  pointsAwarded: number;
  comboAfter: number;
  answeredAt: string;
}

export interface GameSessionCompletedEventPayload {
  sessionId: string;
  userId: string;
  mode: GameMode;
  scope: GameScope;
  totalScore: number;
  accuracy: number;
  isPerfect: boolean;
  durationMs: number;
  completedAt: string;
}

/**
 * Read-optimized question projection for future game consumers.
 * NOTE: Canonical question source is always CORE; this is a consumer projection.
 */
export interface GameQuestionProjection {
  questionId: string;
  subjectId: string;
  topicId: string;
  text: string;
  options: Array<{
    id: string;
    text: string;
  }>;
  difficulty?: "easy" | "medium" | "hard";
  timeLimitSeconds?: number;
}
