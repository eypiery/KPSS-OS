/**
 * @fileoverview PostgreSQL implementations of GameSessionRepository and GameResultRepository.
 * Physical Isolation: Enforces transaction safety, atomic constraints, and idempotency in Game DB.
 */

import postgres from "postgres";
import type { SessionStatus, GameScope, GameMode } from "@kpss/contracts";
import type {
  FinalizationRecord,
  FinalizationSource,
  ServerGameSession,
  ServerGameAnswer,
  ServerGameResult,
  ServerGameItem,
  SessionAuthority,
} from "../domain/types.js";
import {
  ANSWERABLE_SESSION_STATUSES,
  type CommitFinalizationInput,
  type CommitFinalizationOutcome,
  type ReserveSessionOutcome,
  type GameSessionRepository,
  type GameResultRepository,
  type SaveAnswerOutcome,
} from "../domain/repository.js";
import { insertGameOutboxRow, type GameOutboxWriter } from "../events/game-outbox.js";

/** A pool client or a transaction: the helpers below run on either. */
type Db = postgres.Sql | postgres.TransactionSql;

export interface PostgresGameSessionRepositoryOptions {
  /** The outbox insert run inside the finalization transaction (default `insertGameOutboxRow`; tests inject failures). */
  outboxWriter?: GameOutboxWriter;
}

interface FinalizationRow {
  session_id: string;
  finalization_version: number;
  evidence_digest: string;
  source: FinalizationSource;
  committed_at: Date;
}

function toFinalizationRecord(row: FinalizationRow): FinalizationRecord {
  return {
    sessionId: row.session_id,
    finalizationVersion: row.finalization_version,
    evidenceDigest: row.evidence_digest,
    source: row.source,
    committedAt: new Date(row.committed_at),
  };
}

export class PostgresGameSessionRepository implements GameSessionRepository {
  private readonly outboxWriter: GameOutboxWriter;

  constructor(
    private readonly sql: postgres.Sql,
    options?: PostgresGameSessionRepositoryOptions
  ) {
    this.outboxWriter = options?.outboxWriter ?? insertGameOutboxRow;
  }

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
        completed_at,
        authority,
        reserve_request_id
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
        ${session.completedAt ?? null},
        ${session.authority ?? "user"},
        ${session.reserveRequestId ?? null}
      )
    `;
  }

  public async findById(sessionId: string): Promise<ServerGameSession | null> {
    return this.loadSession(this.sql, sessionId, false);
  }

  public async findByReserveRequestId(
    userId: string,
    reserveRequestId: string
  ): Promise<ServerGameSession | null> {
    const rows = await this.sql<Array<{ id: string }>>`
      SELECT id
      FROM game_sessions
      WHERE user_id = ${userId} AND reserve_request_id = ${reserveRequestId}
      LIMIT 1
    `;
    if (rows.length === 0) return null;
    return this.findById(rows[0]!.id);
  }

  public async reserveSession(session: ServerGameSession): Promise<ReserveSessionOutcome> {
    const candidate: ServerGameSession = {
      ...session,
      authority: session.authority ?? "realtime",
    };
    try {
      await this.create(candidate);
      return { kind: "created", session: candidate };
    } catch (err) {
      const pgCode =
        err !== null && typeof err === "object" && "code" in err
          ? (err as { code?: unknown }).code
          : undefined;
      if (pgCode === "23505" && candidate.reserveRequestId) {
        const existing = await this.findByReserveRequestId(
          candidate.userId,
          candidate.reserveRequestId
        );
        if (existing) {
          return { kind: "existing", session: existing };
        }
      }
      throw err;
    }
  }

  /** Loads a session; with `forUpdate` the session row is locked (`SELECT … FOR UPDATE`) on `db`'s transaction. */
  private async loadSession(
    db: Db,
    sessionId: string,
    forUpdate: boolean
  ): Promise<ServerGameSession | null> {
    const sessionRows = forUpdate
      ? await db<SessionRow[]>`
      SELECT id, user_id, mode, scope, scope_label, status, items, created_at, expires_at, completed_at, authority, reserve_request_id
      FROM game_sessions
      WHERE id = ${sessionId}
      FOR UPDATE
    `
      : await db<
      SessionRow[]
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
        completed_at,
        authority,
        reserve_request_id
      FROM game_sessions
      WHERE id = ${sessionId}
      LIMIT 1
    `;

    if (sessionRows.length === 0) return null;
    const row = sessionRows[0];

    const answerRows = await db<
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
      ORDER BY answered_at ASC, item_id ASC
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
      authority: row.authority,
      reserveRequestId: row.reserve_request_id ?? undefined,
    };
  }

  public async saveAnswer(
    sessionId: string,
    answer: ServerGameAnswer,
    updatedStatus?: SessionStatus
  ): Promise<SaveAnswerOutcome> {
    const outcome = await this.sql.begin(async (tx): Promise<SaveAnswerOutcome> => {
      // W11-G: take the SAME row lock commitFinalization takes, so an answer and a finalization of one session are
      // serialized and a late answer can never reopen or extend a finalized session (D-W11-13).
      const locked = await tx<Array<{ status: SessionStatus }>>`
        SELECT status FROM game_sessions WHERE id = ${sessionId} FOR UPDATE
      `;
      if (locked.length === 0) return "closed";

      const stored = await tx`
        SELECT 1 FROM game_answers WHERE session_id = ${sessionId} AND item_id = ${answer.itemId}
      `;
      if (stored.length > 0) return "duplicate";

      if (!ANSWERABLE_SESSION_STATUSES.includes(locked[0]!.status)) return "closed";
      const finalized = await tx`
        SELECT 1 FROM game_session_finalizations WHERE session_id = ${sessionId}
      `;
      if (finalized.length > 0) return "closed";

      const inserted = await tx`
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
        RETURNING item_id
      `;
      // Fail-safe only: unreachable under the row lock.
      if (inserted.length === 0) return "duplicate";

      if (updatedStatus) {
        await tx`
          UPDATE game_sessions
          SET status = ${updatedStatus}
          WHERE id = ${sessionId} AND status IN ('created', 'active')
        `;
      }
      return "saved";
    });
    return outcome as SaveAnswerOutcome;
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

  public async findFinalization(sessionId: string): Promise<FinalizationRecord | null> {
    return readFinalization(this.sql, sessionId);
  }

  public async commitFinalization(input: CommitFinalizationInput): Promise<CommitFinalizationOutcome> {
    const outcome = await this.sql.begin(async (tx): Promise<CommitFinalizationOutcome> => {
      // 1. Serialize every finalizer of this session on its row lock.
      const session = await this.loadSession(tx, input.sessionId, true);
      if (!session) return { kind: "not-found" };

      // 2. First commit wins.
      const existing = await readFinalization(tx, input.sessionId);
      if (existing) {
        return { kind: "existing", finalization: existing, result: await readResult(tx, input.sessionId) };
      }

      // 3. A result written before migration 0002 (no finalization row).
      const legacy = await readResult(tx, input.sessionId);
      if (legacy) return { kind: "legacy-result", result: legacy };

      // 4. Plan from the locked state (may throw: nothing is written).
      const plan = input.plan(session);
      const f = plan.finalization;

      const inserted = await tx<Array<{ session_id: string }>>`
        INSERT INTO game_session_finalizations (
          session_id, finalization_version, evidence_digest, source, committed_at
        ) VALUES (
          ${f.sessionId}, ${f.finalizationVersion}, ${f.evidenceDigest}, ${f.source}, ${f.committedAt}
        )
        ON CONFLICT (session_id) DO NOTHING
        RETURNING session_id
      `;
      if (inserted.length === 0) {
        // Unreachable under the row lock; a fail-safe that never double-writes.
        const raced = await readFinalization(tx, input.sessionId);
        if (!raced) throw new Error("game_session_finalizations conflict without a stored row");
        return { kind: "existing", finalization: raced, result: await readResult(tx, input.sessionId) };
      }

      await insertResult(tx, plan.result);
      await tx`
        UPDATE game_sessions
        SET status = 'completed', completed_at = ${f.committedAt}
        WHERE id = ${input.sessionId}
      `;
      await this.outboxWriter(tx, plan.outbox);

      return { kind: "committed", finalization: f, result: plan.result };
    });
    return outcome as CommitFinalizationOutcome;
  }
}

interface SessionRow {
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
  authority: SessionAuthority;
  reserve_request_id: string | null;
}

interface ResultRow {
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
}

function toResult(r: ResultRow): ServerGameResult {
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

async function readFinalization(db: Db, sessionId: string): Promise<FinalizationRecord | null> {
  const rows = await db<FinalizationRow[]>`
    SELECT session_id, finalization_version, evidence_digest, source, committed_at
    FROM game_session_finalizations
    WHERE session_id = ${sessionId}
  `;
  return rows.length === 0 ? null : toFinalizationRecord(rows[0]);
}

async function readResult(db: Db, sessionId: string): Promise<ServerGameResult | null> {
  const rows = await db<ResultRow[]>`
    SELECT
      session_id, user_id, mode, scope, correct_count, wrong_count, accuracy, best_combo,
      base_points, combo_points, perfect_bonus, total_score, is_perfect, duration_ms, created_at
    FROM game_results
    WHERE session_id = ${sessionId}
    LIMIT 1
  `;
  return rows.length === 0 ? null : toResult(rows[0]);
}

/** Plain INSERT (no ON CONFLICT): inside the finalization transaction a duplicate must abort, never be swallowed. */
async function insertResult(db: Db, result: ServerGameResult): Promise<void> {
  await db`
    INSERT INTO game_results (
      session_id, user_id, mode, scope, correct_count, wrong_count, accuracy, best_combo,
      base_points, combo_points, perfect_bonus, total_score, is_perfect, duration_ms, created_at
    ) VALUES (
      ${result.sessionId},
      ${result.userId},
      ${result.mode},
      ${db.json(result.scope as unknown as postgres.JSONValue)},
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
  `;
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
