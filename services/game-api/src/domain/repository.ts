/**
 * @fileoverview Repository interfaces for Game Session and Game Result persistence.
 * Zero cross-database foreign keys; stable UUID references only.
 */

import type { SessionStatus } from "@kpss/contracts";
import type {
  FinalizationRecord,
  ServerGameSession,
  ServerGameAnswer,
  ServerGameResult,
} from "./types.js";
import type { GameOutboxRow } from "../events/game-outbox.js";

/**
 * W11-G — what a finalization commits, computed by the domain from the session state read UNDER the session lock.
 * The planner may throw a `ServiceError` (e.g. `EVIDENCE_INVALID`, `SESSION_NOT_FINALIZABLE`); nothing is then written.
 */
export interface FinalizationPlan {
  finalization: FinalizationRecord;
  result: ServerGameResult;
  outbox: GameOutboxRow;
}

export type FinalizationPlanner = (session: ServerGameSession) => FinalizationPlan;

/**
 * W11-G — the outcome of one `commitFinalization` transaction:
 *  - `committed`     — this call inserted the finalization, the result, the session completion and one outbox row;
 *  - `existing`      — a finalization was already committed (first commit wins); nothing was written;
 *  - `legacy-result` — a `game_results` row exists without a finalization (written before migration 0002); nothing
 *                      was written;
 *  - `not-found`     — no such session.
 */
export type CommitFinalizationOutcome =
  | { kind: "committed"; finalization: FinalizationRecord; result: ServerGameResult }
  | { kind: "existing"; finalization: FinalizationRecord; result: ServerGameResult | null }
  | { kind: "legacy-result"; result: ServerGameResult }
  | { kind: "not-found" };

export interface CommitFinalizationInput {
  sessionId: string;
  /** The result store (the Postgres adapter writes `game_results` on its own transaction and ignores it). */
  resultRepo: GameResultRepository;
  plan: FinalizationPlanner;
}

/**
 * W11-G — the outcome of one `saveAnswer` call, decided UNDER the session lock (the same lock `commitFinalization`
 * takes), so a late answer can never reopen or extend a finalized session (D-W11-13 post-commit invariant):
 *  - `saved`     — the answer was stored and the session status updated (only while the session is still open);
 *  - `duplicate` — an answer for this item is already stored; nothing was written (first answer wins);
 *  - `closed`    — the session is no longer open (`completed` / `abandoned` / `expired`, a committed finalization, or
 *                  no such session); nothing was written.
 */
export type SaveAnswerOutcome = "saved" | "duplicate" | "closed";

/** Session statuses that still accept answers (mirrors `assertCanAnswerSession`). */
export const ANSWERABLE_SESSION_STATUSES: readonly SessionStatus[] = ["created", "active"];

/** W12-G — atomic outcome of reserving a realtime session keyed by `(userId, reserveRequestId)`. */
export type ReserveSessionOutcome =
  | { kind: "created"; session: ServerGameSession }
  | { kind: "existing"; session: ServerGameSession };

export interface GameSessionRepository {
  create(session: ServerGameSession): Promise<void>;
  findById(sessionId: string): Promise<ServerGameSession | null>;
  findByReserveRequestId(userId: string, reserveRequestId: string): Promise<ServerGameSession | null>;
  reserveSession(session: ServerGameSession): Promise<ReserveSessionOutcome>;
  saveAnswer(
    sessionId: string,
    answer: ServerGameAnswer,
    updatedStatus?: SessionStatus
  ): Promise<SaveAnswerOutcome>;
  finalizeSession(
    sessionId: string,
    result: ServerGameResult,
    completedAt: Date
  ): Promise<void>;
  /**
   * W11-G — ONE all-or-nothing transaction: lock the session row → (existing finalization? legacy result?) → plan →
   * insert the finalization (`ON CONFLICT DO NOTHING`) → insert `game_results` → set the session `completed` +
   * `completed_at` → insert one `game_outbox` row. Any failure leaves no finalization, no result, no outbox row and
   * the session's `status` / `completed_at` unchanged.
   */
  commitFinalization(input: CommitFinalizationInput): Promise<CommitFinalizationOutcome>;
  /** W11-G — the committed finalization of a session, if any. */
  findFinalization(sessionId: string): Promise<FinalizationRecord | null>;
}

export interface GameResultRepository {
  saveResult(result: ServerGameResult): Promise<void>;
  findBySessionId(sessionId: string): Promise<ServerGameResult | null>;
  findByUserId(userId: string, limit?: number): Promise<ServerGameResult[]>;
}

/**
 * In-memory repository implementation for testability and standalone service operation.
 */
export interface InMemoryGameSessionRepositoryOptions {
  /**
   * Called with the outbox row BEFORE anything is applied; a throw aborts the whole finalization (the in-memory
   * equivalent of the Postgres outbox insert failing inside the transaction). Default: no-op.
   */
  outboxWriter?: (row: GameOutboxRow) => void | Promise<void>;
}

export class InMemoryGameSessionRepository implements GameSessionRepository {
  private readonly sessions: Map<string, ServerGameSession> = new Map();
  private readonly finalizations: Map<string, FinalizationRecord> = new Map();
  private readonly outbox: GameOutboxRow[] = [];
  private readonly sessionLocks: Map<string, Promise<void>> = new Map();
  private readonly outboxWriter: (row: GameOutboxRow) => void | Promise<void>;

  constructor(options?: InMemoryGameSessionRepositoryOptions) {
    this.outboxWriter = options?.outboxWriter ?? (() => undefined);
  }

  public async create(session: ServerGameSession): Promise<void> {
    this.sessions.set(session.id, {
      ...session,
      answers: new Map(session.answers),
      idempotencyKeys: new Set(session.idempotencyKeys),
      authority: session.authority ?? "user",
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

  public async findByReserveRequestId(
    userId: string,
    reserveRequestId: string
  ): Promise<ServerGameSession | null> {
    for (const session of this.sessions.values()) {
      if (session.userId === userId && session.reserveRequestId === reserveRequestId) {
        return {
          ...session,
          answers: new Map(session.answers),
          idempotencyKeys: new Set(session.idempotencyKeys),
        };
      }
    }
    return null;
  }

  public async reserveSession(session: ServerGameSession): Promise<ReserveSessionOutcome> {
    if (session.reserveRequestId) {
      for (const existing of this.sessions.values()) {
        if (existing.userId === session.userId && existing.reserveRequestId === session.reserveRequestId) {
          return {
            kind: "existing",
            session: {
              ...existing,
              answers: new Map(existing.answers),
              idempotencyKeys: new Set(existing.idempotencyKeys),
            },
          };
        }
      }
    }
    const stored: ServerGameSession = {
      ...session,
      answers: new Map(session.answers),
      idempotencyKeys: new Set(session.idempotencyKeys),
      authority: session.authority ?? "realtime",
    };
    this.sessions.set(stored.id, stored);
    return {
      kind: "created",
      session: {
        ...stored,
        answers: new Map(stored.answers),
        idempotencyKeys: new Set(stored.idempotencyKeys),
      },
    };
  }

  public async saveAnswer(
    sessionId: string,
    answer: ServerGameAnswer,
    updatedStatus?: SessionStatus
  ): Promise<SaveAnswerOutcome> {
    // Same per-session serialization as commitFinalization (the in-memory `SELECT … FOR UPDATE`).
    return this.withSessionLock(sessionId, async (): Promise<SaveAnswerOutcome> => {
      const session = this.sessions.get(sessionId);
      if (!session) return "closed";
      if (session.answers.has(answer.itemId)) return "duplicate";
      if (!ANSWERABLE_SESSION_STATUSES.includes(session.status) || this.finalizations.has(sessionId)) {
        return "closed";
      }

      session.answers.set(answer.itemId, answer);
      if (answer.idempotencyKey) {
        session.idempotencyKeys.add(answer.idempotencyKey);
      }
      if (updatedStatus) {
        session.status = updatedStatus;
      }
      return "saved";
    });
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

  public async findFinalization(sessionId: string): Promise<FinalizationRecord | null> {
    const record = this.finalizations.get(sessionId);
    return record ? { ...record } : null;
  }

  /** Test/introspection view of the in-memory outbox (row copies). */
  public listOutbox(): GameOutboxRow[] {
    return this.outbox.map((row) => ({ ...row }));
  }

  /** Test/introspection view of the committed finalizations. */
  public listFinalizations(): FinalizationRecord[] {
    return Array.from(this.finalizations.values()).map((r) => ({ ...r }));
  }

  public async commitFinalization(input: CommitFinalizationInput): Promise<CommitFinalizationOutcome> {
    return this.withSessionLock(input.sessionId, async () => {
      const stored = this.sessions.get(input.sessionId);
      if (!stored) return { kind: "not-found" };

      const existing = this.finalizations.get(input.sessionId);
      if (existing) {
        return {
          kind: "existing",
          finalization: { ...existing },
          result: await input.resultRepo.findBySessionId(input.sessionId),
        };
      }

      const legacy = await input.resultRepo.findBySessionId(input.sessionId);
      if (legacy) return { kind: "legacy-result", result: legacy };

      const snapshot = (await this.findById(input.sessionId)) as ServerGameSession;
      const plan = input.plan(snapshot);

      // Fallible steps first; nothing is applied until all of them succeeded (all-or-nothing).
      await this.outboxWriter(plan.outbox);
      await input.resultRepo.saveResult(plan.result);

      this.finalizations.set(input.sessionId, { ...plan.finalization });
      stored.status = "completed";
      stored.completedAt = plan.finalization.committedAt;
      this.outbox.push({ ...plan.outbox });

      return { kind: "committed", finalization: { ...plan.finalization }, result: plan.result };
    });
  }

  /** Serializes finalizations of one session (the in-memory `SELECT … FOR UPDATE`). */
  private async withSessionLock<T>(sessionId: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.sessionLocks.get(sessionId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const chained = previous.then(() => current);
    this.sessionLocks.set(sessionId, chained);
    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (this.sessionLocks.get(sessionId) === chained) this.sessionLocks.delete(sessionId);
    }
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
