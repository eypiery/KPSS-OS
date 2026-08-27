/**
 * @fileoverview PostgreSQL implementations of GameSessionRepository and GameResultRepository.
 * Physical Isolation: Enforces transaction safety, atomic constraints, and idempotency in Game DB.
 */

import postgres from "postgres";
import type { SessionStatus, GameScope, GameMode } from "@kpss/contracts";
import type {
  ServerGameSession,
  ServerGameAnswer,
  ServerGameResult,
  ServerGameItem,
} from "../domain/types.js";
import type {
  GameSessionRepository,
  GameResultRepository,
} from "../domain/repository.js";

export class PostgresGameSessionRepository implements GameSessionRepository {
  constructor(private readonly sql: postgres.Sql) {}

  public async create(session: ServerGameSession): Promise<void> {
    await this.sql`
      INSERT INTO game_sessions (
        id,
        user_id,
        mode,
        scope,
        scope_label,
        status,
        items,
        created_at,
        expires_at,
        completed_at
      ) VALUES (
        ${session.id},
        ${session.userId},
        ${session.mode},
        ${this.sql.json(session.scope as unknown as postgres.JSONValue)},
        ${session.scopeLabel},
        ${session.status},
        ${this.sql.json(session.items as unknown as postgres.JSONValue)},
        ${session.createdAt},
        ${session.expiresAt},
        ${session.completedAt ?? null}
      )
    `;
  }

  public async findById(sessionId: string): Promise<ServerGameSession | null> {
    const sessionRows = await this.sql<
      Array<{
        id: string;
        user_id: string;
        mode: GameMode;
        scope: GameScope;
        scope_label: string;
        status: SessionStatus;
        items: ServerGameItem[];
        created_at: Date;
        expires_at: Date;
        completed_at: Date | null;
      }>
    >`
      SELECT
        id,
        user_id,
        mode,
        scope,
        scope_label,
        status,
        items,
        created_at,
        expires_at,
        completed_at
      FROM game_sessions
      WHERE id = ${sessionId}
      LIMIT 1
    `;

    if (sessionRows.length === 0) return null;
    const row = sessionRows[0];

    const answerRows = await this.sql<
      Array<{
        item_id: string;
        selected_index: number | null;
        is_correct: boolean;
        points: number;
        combo_after: number;
        elapsed_ms: number;
        idempotency_key: string | null;
        answered_at: Date;
      }>
    >`
      SELECT
        item_id,
        selected_index,
        is_correct,
        points,
        combo_after,
        elapsed_ms,
        idempotency_key,
        answered_at
      FROM game_answers
      WHERE session_id = ${sessionId}
      ORDER BY answered_at ASC
    `;

    const answers = new Map<string, ServerGameAnswer>();
    const idempotencyKeys = new Set<string>();

    for (const ans of answerRows) {
      answers.set(ans.item_id, {
        itemId: ans.item_id,
        selectedIndex: ans.selected_index,
        isCorrect: ans.is_correct,
        points: ans.points,
        comboAfter: ans.combo_after,
        elapsedMs: ans.elapsed_ms,
        answeredAt: ans.answered_at,
        idempotencyKey: ans.idempotency_key ?? undefined,
      });
      if (ans.idempotency_key) {
        idempotencyKeys.add(ans.idempotency_key);
      }
    }

    return {
      id: row.id,
      userId: row.user_id,
      mode: row.mode,
      scope: row.scope,
      scopeLabel: row.scope_label,
      status: row.status,
      items: row.items,
      answers,
      createdAt: new Date(row.created_at),
      expiresAt: new Date(row.expires_at),
      completedAt: row.completed_at ? new Date(row.completed_at) : undefined,
      idempotencyKeys,
    };
  }

  public async saveAnswer(
    sessionId: string,
    answer: ServerGameAnswer,
    updatedStatus?: SessionStatus
  ): Promise<void> {
    await this.sql.begin(async (tx) => {
      await tx`
        INSERT INTO game_answers (
          session_id,
          item_id,
          selected_index,
          is_correct,
          points,
          combo_after,
          elapsed_ms,
          idempotency_key,
          answered_at
        ) VALUES (
          ${sessionId},
          ${answer.itemId},
          ${answer.selectedIndex},
          ${answer.isCorrect},
          ${answer.points},
          ${answer.comboAfter},
          ${answer.elapsedMs},
          ${answer.idempotencyKey ?? null},
          ${answer.answeredAt}
        )
        ON CONFLICT (session_id, item_id) DO NOTHING
      `;

      if (updatedStatus) {
        await tx`
          UPDATE game_sessions
          SET status = ${updatedStatus}
          WHERE id = ${sessionId}
        `;
      }
    });
  }

  public async finalizeSession(
    sessionId: string,
    _result: ServerGameResult,
    completedAt: Date
  ): Promise<void> {
    await this.sql`
      UPDATE game_sessions
      SET status = 'completed', completed_at = ${completedAt}
      WHERE id = ${sessionId}
    `;
  }
}

export class PostgresGameResultRepository implements GameResultRepository {
  constructor(private readonly sql: postgres.Sql) {}

  public async saveResult(result: ServerGameResult): Promise<void> {
    await this.sql`
      INSERT INTO game_results (
        session_id,
        user_id,
        mode,
        scope,
        correct_count,
        wrong_count,
        accuracy,
        best_combo,
        base_points,
        combo_points,
        perfect_bonus,
        total_score,
        is_perfect,
        duration_ms,
        created_at
      ) VALUES (
        ${result.sessionId},
        ${result.userId},
        ${result.mode},
        ${this.sql.json(result.scope as unknown as postgres.JSONValue)},
        ${result.correctCount},
        ${result.wrongCount},
        ${result.accuracy},
        ${result.bestCombo},
        ${result.basePoints},
        ${result.comboPoints},
        ${result.perfectBonus},
        ${result.totalScore},
        ${result.isPerfect},
        ${result.durationMs},
        ${new Date(result.createdAt)}
      )
      ON CONFLICT (session_id) DO NOTHING
    `;
  }

  public async findBySessionId(sessionId: string): Promise<ServerGameResult | null> {
    const rows = await this.sql<
      Array<{
        session_id: string;
        user_id: string;
        mode: GameMode;
        scope: GameScope;
        correct_count: number;
        wrong_count: number;
        accuracy: number;
        best_combo: number;
        base_points: number;
        combo_points: number;
        perfect_bonus: number;
        total_score: number;
        is_perfect: boolean;
        duration_ms: number;
        created_at: Date;
      }>
    >`
      SELECT
        session_id,
        user_id,
        mode,
        scope,
        correct_count,
        wrong_count,
        accuracy,
        best_combo,
        base_points,
        combo_points,
        perfect_bonus,
        total_score,
        is_perfect,
        duration_ms,
        created_at
      FROM game_results
      WHERE session_id = ${sessionId}
      LIMIT 1
    `;

    if (rows.length === 0) return null;
    const r = rows[0];

    return {
      sessionId: r.session_id,
      userId: r.user_id,
      mode: r.mode,
      scope: r.scope,
      correctCount: r.correct_count,
      wrongCount: r.wrong_count,
      accuracy: r.accuracy,
      bestCombo: r.best_combo,
      basePoints: r.base_points,
      comboPoints: r.combo_points,
      perfectBonus: r.perfect_bonus,
      totalScore: r.total_score,
      isPerfect: r.is_perfect,
      durationMs: r.duration_ms,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  public async findByUserId(userId: string, limit = 20): Promise<ServerGameResult[]> {
    const rows = await this.sql<
      Array<{
        session_id: string;
        user_id: string;
        mode: GameMode;
        scope: GameScope;
        correct_count: number;
        wrong_count: number;
        accuracy: number;
        best_combo: number;
        base_points: number;
        combo_points: number;
        perfect_bonus: number;
        total_score: number;
        is_perfect: boolean;
        duration_ms: number;
        created_at: Date;
      }>
    >`
      SELECT
        session_id,
        user_id,
        mode,
        scope,
        correct_count,
        wrong_count,
        accuracy,
        best_combo,
        base_points,
        combo_points,
        perfect_bonus,
        total_score,
        is_perfect,
        duration_ms,
        created_at
      FROM game_results
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT ${limit}
    `;

    return rows.map((r) => ({
      sessionId: r.session_id,
      userId: r.user_id,
      mode: r.mode,
      scope: r.scope,
      correctCount: r.correct_count,
      wrongCount: r.wrong_count,
      accuracy: r.accuracy,
      bestCombo: r.best_combo,
      basePoints: r.base_points,
      comboPoints: r.combo_points,
      perfectBonus: r.perfect_bonus,
      totalScore: r.total_score,
      isPerfect: r.is_perfect,
      durationMs: r.duration_ms,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }
}
