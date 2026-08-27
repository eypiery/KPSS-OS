/**
 * @fileoverview Repository interfaces for Game Session and Game Result persistence.
 * Zero cross-database foreign keys; stable UUID references only.
 */

import type { SessionStatus } from "@kpss/contracts";
import type { ServerGameSession, ServerGameAnswer, ServerGameResult } from "./types.js";

export interface GameSessionRepository {
  create(session: ServerGameSession): Promise<void>;
  findById(sessionId: string): Promise<ServerGameSession | null>;
  saveAnswer(
    sessionId: string,
    answer: ServerGameAnswer,
    updatedStatus?: SessionStatus
  ): Promise<void>;
  finalizeSession(
    sessionId: string,
    result: ServerGameResult,
    completedAt: Date
  ): Promise<void>;
}

export interface GameResultRepository {
  saveResult(result: ServerGameResult): Promise<void>;
  findBySessionId(sessionId: string): Promise<ServerGameResult | null>;
  findByUserId(userId: string, limit?: number): Promise<ServerGameResult[]>;
}

/**
 * In-memory repository implementation for testability and standalone service operation.
 */
export class InMemoryGameSessionRepository implements GameSessionRepository {
  private readonly sessions: Map<string, ServerGameSession> = new Map();

  public async create(session: ServerGameSession): Promise<void> {
    this.sessions.set(session.id, {
      ...session,
      answers: new Map(session.answers),
      idempotencyKeys: new Set(session.idempotencyKeys),
    });
  }

  public async findById(sessionId: string): Promise<ServerGameSession | null> {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    return {
      ...session,
      answers: new Map(session.answers),
      idempotencyKeys: new Set(session.idempotencyKeys),
    };
  }

  public async saveAnswer(
    sessionId: string,
    answer: ServerGameAnswer,
    updatedStatus?: SessionStatus
  ): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.answers.set(answer.itemId, answer);
    if (answer.idempotencyKey) {
      session.idempotencyKeys.add(answer.idempotencyKey);
    }
    if (updatedStatus) {
      session.status = updatedStatus;
    }
  }

  public async finalizeSession(
    sessionId: string,
    _result: ServerGameResult,
    completedAt: Date
  ): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    session.status = "completed";
    session.completedAt = completedAt;
  }
}

export class InMemoryGameResultRepository implements GameResultRepository {
  private readonly results: Map<string, ServerGameResult> = new Map();

  public async saveResult(result: ServerGameResult): Promise<void> {
    this.results.set(result.sessionId, { ...result });
  }

  public async findBySessionId(sessionId: string): Promise<ServerGameResult | null> {
    const result = this.results.get(sessionId);
    return result ? { ...result } : null;
  }

  public async findByUserId(userId: string, limit = 20): Promise<ServerGameResult[]> {
    return Array.from(this.results.values())
      .filter((r) => r.userId === userId)
      .slice(0, limit);
  }
}
