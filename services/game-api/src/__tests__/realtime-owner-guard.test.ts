/**
 * W12-G tests 4, 5 & 9 — Single owner per session (`authority`) and no expiry check on finalize
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-4, D-W12-8; §4 "W12-G" tests 4, 5, 9).
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { describe, it, expect, afterEach } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import { isGameCoreFinalizeSessionResponse } from "@kpss/contracts";
import { createGameApp, type GameAppInstance } from "../app.js";
import { FINALIZABLE_STATUSES } from "../domain/finalize.js";
import { SAMPLE_GAME_QUESTIONS } from "../domain/mock-data.js";
import type { InMemoryGameSessionRepository } from "../domain/repository.js";
import type { ReserveCapableSession } from "../domain/reserve.js";
import { INTERNAL_RESERVE_ROUTE } from "../routes/internal-reserve.js";

const USER_SUB = "7d400000-0000-4000-8000-000000000001";
const USER_TOKEN = "w12g-owner-guard-user-bearer";
const REALTIME_CALLER = "realtime-game";
const REALTIME_CREDENTIAL = "w12g-owner-guard-realtime-secret";
const OTHER_CALLER = "other-service";
const OTHER_CREDENTIAL = "w12g-owner-guard-other-secret";
const REGISTRY = JSON.stringify({
  [REALTIME_CALLER]: REALTIME_CREDENTIAL,
  [OTHER_CALLER]: OTHER_CREDENTIAL,
});

interface ErrorBody {
  error: {
    code: string;
    failure?: { code: string; storedVersion?: number | null };
  };
}

describe("W12-G tests 4, 5 & 9 — single owner guard and finalize status semantics", () => {
  let app: GameAppInstance | undefined;

  afterEach(async () => {
    if (app) await app.close();
    app = undefined;
  });

  async function boot(): Promise<string> {
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(USER_TOKEN, {
      sub: USER_SUB,
      email: "learner@kpss.test",
      role: "authenticated",
    });

    app = createGameApp({
      config: {
        port: 0,
        environment: "test",
        reserveCommandEnabled: true,
        finalizeCommandEnabled: true,
        serviceAuthCallersJson: REGISTRY,
      } as Record<string, unknown>,
      verifier,
    });
    const { port } = await app.server.listen(0, "127.0.0.1");
    return `http://127.0.0.1:${port}`;
  }

  async function reserveSession(url: string): Promise<{ sessionId: string; itemId: string }> {
    const res = await fetch(`${url}${INTERNAL_RESERVE_ROUTE}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-service-caller": REALTIME_CALLER,
        "x-service-auth": REALTIME_CREDENTIAL,
        Authorization: `Bearer ${USER_TOKEN}`,
      },
      body: JSON.stringify({
        reserveRequestId: randomUUID(),
        mode: "hizli-tur",
        scope: { mode: "karisik" },
      }),
    });
    expect(res.status).toBe(201);
    const data = (await res.json()) as { sessionId: string; items: Array<{ itemId: string }> };
    return { sessionId: data.sessionId, itemId: data.items[0]!.itemId };
  }

  function finalizeBody(
    sessionId: string,
    itemId: string,
    selectedIndex: number | null = 0,
    elapsedMs = 900
  ) {
    return {
      sessionId,
      finalizationVersion: 1,
      source: "realtime-game",
      evidence: { answers: [{ itemId, selectedIndex, elapsedMs }] },
      requestedAt: "2026-11-20T12:00:00.000Z",
    };
  }

  it("(4) user /answers and /finish on a realtime session -> 409 SESSION_NOT_FINALIZABLE; zero writes", async () => {
    const url = await boot();
    const { sessionId, itemId } = await reserveSession(url);

    const ansRes = await fetch(`${url}/v1/sessions/${sessionId}/answers`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${USER_TOKEN}` },
      body: JSON.stringify({ itemId, selectedIndex: 0, elapsedMs: 500 }),
    });
    expect(ansRes.status).toBe(409);
    const ansJson = (await ansRes.json()) as ErrorBody;
    expect(ansJson.error.failure?.code).toBe("SESSION_NOT_FINALIZABLE");

    const finishRes = await fetch(`${url}/v1/sessions/${sessionId}/finish`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${USER_TOKEN}` },
      body: JSON.stringify({}),
    });
    expect(finishRes.status).toBe(409);
    const finishJson = (await finishRes.json()) as ErrorBody;
    expect(finishJson.error.failure?.code).toBe("SESSION_NOT_FINALIZABLE");

    const repo = app!.sessionRepo as InMemoryGameSessionRepository;
    const stored = await repo.findById(sessionId);
    expect(stored!.answers.size).toBe(0);
    expect(stored!.status).toBe("active");
    expect(repo.listFinalizations()).toHaveLength(0);
    expect(repo.listOutbox()).toHaveLength(0);
    expect(await app!.resultRepo.findBySessionId(sessionId)).toBeNull();
  });

  it("(5a) internal finalize on an unfinalized user session -> 409 SESSION_NOT_FINALIZABLE; replay after user /finish -> ALREADY_COMMITTED", async () => {
    const url = await boot();

    // Start a user-owned session via POST /v1/sessions
    const startRes = await fetch(`${url}/v1/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${USER_TOKEN}` },
      body: JSON.stringify({ mode: "hizli-tur", scope: { mode: "karisik" } }),
    });
    expect(startRes.status).toBe(200);
    const started = (await startRes.json()) as { sessionId: string; items: Array<{ itemId: string }> };
    const firstItemId = started.items[0]!.itemId;

    // Unfinalized user session refused on internal finalize
    const blocked = await fetch(`${url}/v1/internal/game/sessions/${started.sessionId}/finalize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-service-caller": REALTIME_CALLER,
        "x-service-auth": REALTIME_CREDENTIAL,
      },
      body: JSON.stringify(finalizeBody(started.sessionId, firstItemId, 0)),
    });
    expect(blocked.status).toBe(409);
    expect(((await blocked.json()) as ErrorBody).error.failure?.code).toBe("SESSION_NOT_FINALIZABLE");

    // Submit answer and finish as user
    const ans = await fetch(`${url}/v1/sessions/${started.sessionId}/answers`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${USER_TOKEN}` },
      body: JSON.stringify({ itemId: firstItemId, selectedIndex: 0, elapsedMs: 1000 }),
    });
    expect(ans.status).toBe(200);

    const userFinish = await fetch(`${url}/v1/sessions/${started.sessionId}/finish`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${USER_TOKEN}` },
      body: JSON.stringify({}),
    });
    expect(userFinish.status).toBe(200);

    // Replay-first invariant (D-W12-4): identical internal finalize after user /finish returns ALREADY_COMMITTED
    const replay = await fetch(`${url}/v1/internal/game/sessions/${started.sessionId}/finalize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-service-caller": REALTIME_CALLER,
        "x-service-auth": REALTIME_CREDENTIAL,
      },
      body: JSON.stringify(finalizeBody(started.sessionId, firstItemId, 0, 1000)),
    });
    expect(replay.status).toBe(200);
    const replayJson = (await replay.json()) as { status: string };
    expect(replayJson.status).toBe("ALREADY_COMMITTED");
    expect(isGameCoreFinalizeSessionResponse(replayJson)).toBe(true);
    expect((app!.sessionRepo as InMemoryGameSessionRepository).listOutbox()).toHaveLength(1);
  });

  it("(5b) realtime session finalized by caller realtime-game -> COMMITTED; other registered caller refused (403)", async () => {
    const url = await boot();
    const { sessionId, itemId } = await reserveSession(url);

    // Another registered service caller cannot finalize a realtime session
    const otherCallerRes = await fetch(`${url}/v1/internal/game/sessions/${sessionId}/finalize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-service-caller": OTHER_CALLER,
        "x-service-auth": OTHER_CREDENTIAL,
      },
      body: JSON.stringify(finalizeBody(sessionId, itemId, 0)),
    });
    expect(otherCallerRes.status).toBe(403);

    const okRes = await fetch(`${url}/v1/internal/game/sessions/${sessionId}/finalize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-service-caller": REALTIME_CALLER,
        "x-service-auth": REALTIME_CREDENTIAL,
      },
      body: JSON.stringify(finalizeBody(sessionId, itemId, 0)),
    });
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as { status: string; result: { totalScore: number } };
    expect(okJson.status).toBe("COMMITTED");
    expect(isGameCoreFinalizeSessionResponse(okJson)).toBe(true);
    expect(okJson.result.totalScore).toBe(100);

    const repo = app!.sessionRepo as InMemoryGameSessionRepository;
    expect(repo.listFinalizations()).toHaveLength(1);
    expect(repo.listOutbox()).toHaveLength(1);
    expect(await app!.resultRepo.findBySessionId(sessionId)).not.toBeNull();
  });

  it("(9) no expiry check added to finalize (D-W12-8): FINALIZABLE_STATUSES unchanged & past-expiresAt realtime session commits", async () => {
    expect([...FINALIZABLE_STATUSES].sort()).toEqual(["active", "completed"]);

    const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const gameServiceSource = readFileSync(path.join(srcRoot, "domain/game-service.ts"), "utf8");
    expect(gameServiceSource).toContain("FINALIZABLE_STATUSES.has(session.status)");
    // `finalize` plan must not reject based on `expiresAt`.
    const finalizeFnIdx = gameServiceSource.indexOf("private async finalize(");
    expect(finalizeFnIdx).toBeGreaterThan(0);
    const finalizeBodySlice = gameServiceSource.slice(finalizeFnIdx);
    expect(finalizeBodySlice).not.toContain("expiresAt");

    const url = await boot();
    const pastNow = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const expiredSession: ReserveCapableSession = {
      id: randomUUID(),
      userId: USER_SUB,
      mode: "hizli-tur",
      scope: { mode: "karisik" },
      scopeLabel: "Karışık Soru Turu",
      status: "active",
      items: SAMPLE_GAME_QUESTIONS.slice(0, 10),
      answers: new Map(),
      createdAt: new Date(pastNow.getTime() - 30 * 60 * 1000),
      expiresAt: pastNow,
      idempotencyKeys: new Set(),
      authority: "realtime",
      reserveRequestId: randomUUID(),
    };
    await app!.sessionRepo.create(expiredSession);

    const res = await fetch(`${url}/v1/internal/game/sessions/${expiredSession.id}/finalize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-service-caller": REALTIME_CALLER,
        "x-service-auth": REALTIME_CREDENTIAL,
      },
      body: JSON.stringify(finalizeBody(expiredSession.id, SAMPLE_GAME_QUESTIONS[0]!.id, 0)),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { status: string };
    expect(json.status).toBe("COMMITTED");
  });
});
