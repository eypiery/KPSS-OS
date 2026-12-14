/**
 * W12-G test 8 — Reserve idempotency, partial unique index bite, and owner race on live PostgreSQL 17
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-4/5/13, §4 "W12-G" test 8).
 *
 *   W12_LIVE_PG_REQUIRED=1 W12_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run services/game-api/src/__tests__/reserve.live-pg.test.ts
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { TestTokenVerifier } from "@kpss/service-core";
import { createGameApp } from "../app.js";
import { runGameMigrations } from "../db/migrate.js";
import {
  PostgresGameResultRepository,
  PostgresGameSessionRepository,
} from "../db/postgres-repository.js";
import { FinalizationError } from "../domain/finalize.js";
import { GameDomainService } from "../domain/game-service.js";
import { SAMPLE_GAME_QUESTIONS } from "../domain/mock-data.js";
import { MockQuestionProvider } from "../domain/question-provider.js";
import { ReserveError, parseReserveCommand, reserveRealtimeSession } from "../domain/reserve.js";
import {
  W12_LIVE_PG_REQUIRED,
  createGameScratchDatabase,
  type GameScratchDatabase,
} from "./support/w12-live-pg.js";

const USER_1 = "7e100000-0000-4000-8000-000000000001";
const USER_2 = "7e100000-0000-4000-8000-000000000002";

describe.skipIf(!W12_LIVE_PG_REQUIRED)("W12-G reserve idempotency & owner guard — live PostgreSQL 17", () => {
  let db: GameScratchDatabase;
  let sessionRepo: PostgresGameSessionRepository;
  let resultRepo: PostgresGameResultRepository;
  let questionProvider: MockQuestionProvider;

  beforeAll(async () => {
    db = await createGameScratchDatabase("w12g_reserve");
    sessionRepo = new PostgresGameSessionRepository(db.sql);
    resultRepo = new PostgresGameResultRepository(db.sql);
    questionProvider = new MockQuestionProvider([
      ...SAMPLE_GAME_QUESTIONS,
      ...Array.from({ length: 10 }, (_, idx) => ({
        ...SAMPLE_GAME_QUESTIONS[0]!,
        id: `tarih-pg-extra#${idx + 1}`,
        questionId: `q-tarih-pg-extra-${idx + 1}`,
      })),
    ]);
  }, 60_000);

  afterAll(async () => {
    if (db) await db.drop();
  });

  it("PG >= 17 with migration 0003 applied idempotently and pre-existing user default preserved", async () => {
    const [{ v }] = await db.sql<Array<{ v: string }>>`SELECT current_setting('server_version') AS v`;
    expect(Number(v.split(".")[0])).toBeGreaterThanOrEqual(17);

    await runGameMigrations(db.sql);
    const cols = await db.sql<Array<{ column_name: string; column_default: string | null }>>`
      SELECT column_name, column_default
      FROM information_schema.columns
      WHERE table_name = 'game_sessions' AND column_name IN ('authority', 'reserve_request_id')
      ORDER BY column_name
    `;
    expect(cols.map((c) => c.column_name)).toEqual(["authority", "reserve_request_id"]);

    const id = randomUUID();
    await db.sql`
      INSERT INTO game_sessions (id, user_id, mode, scope, scope_label, status, items, expires_at)
      VALUES (${id}, ${USER_1}, 'hizli-tur', '{"mode":"karisik"}'::jsonb, 'Karışık Soru Turu', 'active', '[]'::jsonb, NOW() + INTERVAL '30 minutes')
    `;
    const [row] = await db.sql<Array<{ authority: string; reserve_request_id: string | null }>>`
      SELECT authority, reserve_request_id FROM game_sessions WHERE id = ${id}
    `;
    expect(row).toEqual({ authority: "user", reserve_request_id: null });
  });

  it("20 concurrent reserves with 20 distinct keys -> 20 realtime sessions", async () => {
    const keys = Array.from({ length: 20 }, () => randomUUID());
    const outcomes = await Promise.all(
      keys.map((reserveRequestId) =>
        reserveRealtimeSession({
          userId: USER_2,
          request: parseReserveCommand({
            reserveRequestId,
            mode: "hizli-tur",
            scope: { mode: "karisik" },
          }),
          sessionRepo,
          questionProvider,
        })
      )
    );

    expect(outcomes.every((o) => o.created)).toBe(true);
    expect(new Set(outcomes.map((o) => o.response.sessionId)).size).toBe(20);

    const [{ count }] = await db.sql<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS count FROM game_sessions
      WHERE user_id = ${USER_2} AND reserve_request_id = ANY(${keys}) AND authority = 'realtime'
    `;
    expect(count).toBe(20);
  });

  it("20 concurrent reserves with ONE key -> 1 session row and 20 identical sessionIds; conflict rejects mismatch", async () => {
    const sharedKey = randomUUID();
    const req = parseReserveCommand({
      reserveRequestId: sharedKey,
      mode: "hizli-tur",
      scope: { mode: "karisik" },
    });

    const outcomes = await Promise.all(
      Array.from({ length: 20 }, () =>
        reserveRealtimeSession({
          userId: USER_1,
          request: req,
          sessionRepo,
          questionProvider,
        })
      )
    );

    expect(outcomes.filter((o) => o.created)).toHaveLength(1);
    expect(outcomes.filter((o) => !o.created)).toHaveLength(19);
    const sessionIds = new Set(outcomes.map((o) => o.response.sessionId));
    expect(sessionIds.size).toBe(1);

    const [{ count }] = await db.sql<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS count FROM game_sessions
      WHERE user_id = ${USER_1} AND reserve_request_id = ${sharedKey}
    `;
    expect(count).toBe(1);

    await expect(
      reserveRealtimeSession({
        userId: USER_1,
        request: parseReserveCommand({
          reserveRequestId: sharedKey,
          mode: "hizli-tur",
          scope: { mode: "ders", subjectSlug: "tarih" },
        }),
        sessionRepo,
        questionProvider,
      })
    ).rejects.toMatchObject({ reserveCode: "RESERVE_CONFLICT", statusCode: 409 });
  });

  it("bite: dropping the partial unique index on a scratch DB yields > 1 session under 20 concurrent reserves", async () => {
    const unindexedDb = await createGameScratchDatabase("w12g_bite");
    try {
      await unindexedDb.sql`DROP INDEX uq_game_sessions_user_reserve_request`;
      // Warm 20 pool connections so all 20 calls execute concurrently without serializing behind TCP/auth setup.
      await Promise.all(Array.from({ length: 20 }, () => unindexedDb.sql`SELECT 1`));
      const unindexedRepo = new PostgresGameSessionRepository(unindexedDb.sql);
      const sharedKey = randomUUID();
      const req = parseReserveCommand({
        reserveRequestId: sharedKey,
        mode: "hizli-tur",
        scope: { mode: "karisik" },
      });

      await Promise.all(
        Array.from({ length: 20 }, () =>
          reserveRealtimeSession({
            userId: USER_1,
            request: req,
            sessionRepo: unindexedRepo,
            questionProvider,
          })
        )
      );

      const [{ count }] = await unindexedDb.sql<Array<{ count: number }>>`
        SELECT COUNT(*)::int AS count FROM game_sessions
        WHERE user_id = ${USER_1} AND reserve_request_id = ${sharedKey}
      `;
      expect(count).toBeGreaterThan(1);
    } finally {
      await unindexedDb.drop();
    }
  });

  it("concurrent user /finish + realtime finalize on one realtime session -> user 409, realtime commits, 1 result & 1 outbox row", async () => {
    const verifier = new TestTokenVerifier();
    const userToken = "w12g-pg-race-user-token";
    verifier.registerMockToken(userToken, {
      sub: USER_1,
      email: "race@kpss.test",
      role: "authenticated",
    });

    const service = new GameDomainService(sessionRepo, resultRepo, questionProvider);
    const reserved = await reserveRealtimeSession({
      userId: USER_1,
      request: parseReserveCommand({
        reserveRequestId: randomUUID(),
        mode: "hizli-tur",
        scope: { mode: "karisik" },
      }),
      sessionRepo,
      questionProvider,
    });
    const sessionId = reserved.response.sessionId;
    const itemId = reserved.response.items[0]!.itemId;

    const app = createGameApp({
      config: {
        port: 0,
        environment: "test",
        reserveCommandEnabled: true,
        finalizeCommandEnabled: true,
        serviceAuthCallersJson: JSON.stringify({ "realtime-game": "pg-race-secret" }),
      } as Record<string, unknown>,
      verifier,
      sql: db.sql,
      sessionRepo,
      resultRepo,
      gameService: service,
      questionProvider,
    });

    const { port } = await app.server.listen(0, "127.0.0.1");
    try {
      const userFinishPromise = fetch(`http://127.0.0.1:${port}/v1/sessions/${sessionId}/finish`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({}),
      });
      const realtimeFinalizePromise = fetch(
        `http://127.0.0.1:${port}/v1/internal/game/sessions/${sessionId}/finalize`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-service-caller": "realtime-game",
            "x-service-auth": "pg-race-secret",
          },
          body: JSON.stringify({
            sessionId,
            finalizationVersion: 1,
            source: "realtime-game",
            evidence: { answers: [{ itemId, selectedIndex: 0, elapsedMs: 650 }] },
            requestedAt: "2026-11-20T12:00:00.000Z",
          }),
        }
      );

      const [userRes, realtimeRes] = await Promise.all([userFinishPromise, realtimeFinalizePromise]);
      expect(userRes.status).toBe(409);
      const userErr = (await userRes.json()) as { error: { failure?: { code: string } } };
      expect(userErr.error.failure?.code).toBe("SESSION_NOT_FINALIZABLE");

      expect(realtimeRes.status).toBe(200);
      const realtimeBody = (await realtimeRes.json()) as { status: string };
      expect(realtimeBody.status).toBe("COMMITTED");

      const [counts] = await db.sql<Array<{ r: number; o: number; f: number }>>`
        SELECT
          (SELECT COUNT(*)::int FROM game_results WHERE session_id = ${sessionId}) AS r,
          (SELECT COUNT(*)::int FROM game_outbox WHERE aggregate_id = ${sessionId}) AS o,
          (SELECT COUNT(*)::int FROM game_session_finalizations WHERE session_id = ${sessionId}) AS f
      `;
      expect(counts).toEqual({ r: 1, o: 1, f: 1 });
    } finally {
      await app.server.close();
    }
  });
});

// Reference ReserveError / FinalizationError types so unused import lint stays clean if needed.
void ReserveError;
void FinalizationError;
