/**
 * W12-G test 8 (in-memory & HTTP route) — Reserve idempotency on `(userId, reserveRequestId)`
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-5, §4 "W12-G" test 8).
 */

import { describe, it, expect, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { TestTokenVerifier } from "@kpss/service-core";
import {
  isGameCoreReserveRealtimeSessionFailure,
  isGameCoreReserveRealtimeSessionResponse,
  type GameCoreReserveRealtimeSessionResponse,
} from "../../../../packages/contracts/src/game-reserve-realtime-session.js";
import { createGameApp, type GameAppInstance } from "../app.js";
import { MockQuestionProvider } from "../domain/question-provider.js";
import { SAMPLE_GAME_QUESTIONS } from "../domain/mock-data.js";
import type { ServerGameItem } from "../domain/types.js";
import { INTERNAL_RESERVE_ROUTE } from "../routes/internal-reserve.js";

const USER_1 = "7d300000-0000-4000-8000-000000000001";
const USER_2 = "7d300000-0000-4000-8000-000000000002";
const TOKEN_1 = "w12g-idem-user-1";
const TOKEN_2 = "w12g-idem-user-2";
const CALLER = "realtime-game";
const CREDENTIAL = "w12g-idem-credential";
const REGISTRY = JSON.stringify({ [CALLER]: CREDENTIAL });

function buildRichQuestionSet(): ServerGameItem[] {
  const extraTarih = Array.from({ length: 10 }, (_, idx) => ({
    ...SAMPLE_GAME_QUESTIONS[0]!,
    id: `tarih-extra#${idx + 1}`,
    questionId: `q-tarih-extra-${idx + 1}`,
    prompt: `Tarih Ek Soru ${idx + 1}`,
  }));
  return [...SAMPLE_GAME_QUESTIONS, ...extraTarih];
}

describe("W12-G test 8 — reserve idempotency and RESERVE_CONFLICT", () => {
  let app: GameAppInstance | undefined;

  afterEach(async () => {
    if (app) await app.close();
    app = undefined;
  });

  async function boot(): Promise<string> {
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(TOKEN_1, { sub: USER_1, email: "u1@kpss.test", role: "authenticated" });
    verifier.registerMockToken(TOKEN_2, { sub: USER_2, email: "u2@kpss.test", role: "authenticated" });

    app = createGameApp({
      config: {
        port: 0,
        environment: "test",
        reserveCommandEnabled: true,
        serviceAuthCallersJson: REGISTRY,
      } as Record<string, unknown>,
      verifier,
      questionProvider: new MockQuestionProvider(buildRichQuestionSet()),
    });
    const { port } = await app.server.listen(0, "127.0.0.1");
    return `http://127.0.0.1:${port}`;
  }

  async function postReserve(url: string, token: string, body: unknown) {
    const res = await fetch(`${url}${INTERNAL_RESERVE_ROUTE}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-service-caller": CALLER,
        "x-service-auth": CREDENTIAL,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as unknown };
  }

  it("same (userId, reserveRequestId) + same mode/scope -> 201 then 200 with identical projection", async () => {
    const url = await boot();
    const reserveRequestId = randomUUID();
    const body = { reserveRequestId, mode: "hizli-tur", scope: { mode: "karisik" } };

    const first = await postReserve(url, TOKEN_1, body);
    const second = await postReserve(url, TOKEN_1, body);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(isGameCoreReserveRealtimeSessionResponse(first.json)).toBe(true);
    expect(isGameCoreReserveRealtimeSessionResponse(second.json)).toBe(true);
    expect(second.json).toEqual(first.json);
    expect(JSON.stringify(second.json)).toBe(JSON.stringify(first.json));
  });

  it("same (userId, reserveRequestId) + different scope -> 409 RESERVE_CONFLICT", async () => {
    const url = await boot();
    const reserveRequestId = randomUUID();

    const first = await postReserve(url, TOKEN_1, {
      reserveRequestId,
      mode: "hizli-tur",
      scope: { mode: "karisik" },
    });
    expect(first.status).toBe(201);

    const conflict = await postReserve(url, TOKEN_1, {
      reserveRequestId,
      mode: "hizli-tur",
      scope: { mode: "ders", subjectSlug: "tarih" },
    });
    expect(conflict.status).toBe(409);
    const err = conflict.json as { error: { code: string; failure: { code: string; message: string } } };
    expect(err.error.code).toBe("CONFLICT");
    expect(err.error.failure.code).toBe("RESERVE_CONFLICT");
    expect(isGameCoreReserveRealtimeSessionFailure(err.error.failure)).toBe(true);

    // Subsequent identical replay still returns 200 with original projection.
    const replay = await postReserve(url, TOKEN_1, {
      reserveRequestId,
      mode: "hizli-tur",
      scope: { mode: "karisik" },
    });
    expect(replay.status).toBe(200);
    expect(replay.json).toEqual(first.json);
  });

  it("same reserveRequestId for two distinct users reserves two independent sessions", async () => {
    const url = await boot();
    const sharedKey = randomUUID();
    const payload = { reserveRequestId: sharedKey, mode: "hizli-tur", scope: { mode: "karisik" } };

    const r1 = await postReserve(url, TOKEN_1, payload);
    const r2 = await postReserve(url, TOKEN_2, payload);

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    const b1 = r1.json as GameCoreReserveRealtimeSessionResponse;
    const b2 = r2.json as GameCoreReserveRealtimeSessionResponse;
    expect(b1.sessionId).not.toBe(b2.sessionId);
  });

  it("20 concurrent identical reserve requests in memory produce 1 created (201) + 19 replays (200)", async () => {
    const url = await boot();
    const reserveRequestId = randomUUID();
    const payload = { reserveRequestId, mode: "hizli-tur", scope: { mode: "karisik" } };

    const results = await Promise.all(Array.from({ length: 20 }, () => postReserve(url, TOKEN_1, payload)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 200)).toHaveLength(19);
    const sessionIds = new Set(
      results.map((r) => (r.json as GameCoreReserveRealtimeSessionResponse).sessionId)
    );
    expect(sessionIds.size).toBe(1);
  });
});
