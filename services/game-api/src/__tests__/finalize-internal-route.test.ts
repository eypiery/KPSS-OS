/**
 * W11-G — directed `game-core.finalize-session` command route (WAVE11_EXECUTION_BRIEF §4 W11-G tests 2, 3, 5, 9).
 *
 *   POST /v1/internal/game/sessions/:id/finalize
 *
 * Absent unless `GAME_FINALIZE_COMMAND_ENABLED=1`; Stage-1 caller registry from `GAME_SERVICE_AUTH_CALLERS_JSON`.
 */

import { describe, it, expect, afterEach } from "vitest";
import { randomUUID } from "node:crypto";
import { TestTokenVerifier } from "@kpss/service-core";
import {
  isGameCoreFinalizeSessionFailure,
  isGameCoreFinalizeSessionResponse,
  type GameScope,
} from "@kpss/contracts";
import { createGameApp, type GameAppInstance } from "../app.js";
import { loadConfig } from "../config.js";
import { SAMPLE_GAME_QUESTIONS } from "../domain/mock-data.js";
import type { InMemoryGameSessionRepository } from "../domain/repository.js";
import type { ServerGameSession } from "../domain/types.js";

const USER = "7d000000-0000-4000-8000-000000000001";
const CALLER = "realtime-game";
const CREDENTIAL = "w11g-pair-credential-realtime";
const REGISTRY = JSON.stringify({ [CALLER]: CREDENTIAL });

const ITEM = (i: number) => SAMPLE_GAME_QUESTIONS[i]!.id;

/** The success or error body of the route (only the fields the assertions read). */
interface RouteJson {
  sessionId: string;
  status: string;
  evidenceDigest: string;
  result: { totalScore: number };
  error: { code: string; failure: { code: string; storedVersion?: number | null } };
}

function session(status: ServerGameSession["status"] = "active"): ServerGameSession {
  const now = new Date();
  return {
    id: randomUUID(),
    userId: USER,
    mode: "hizli-tur",
    scope: { mode: "karisik" } as GameScope,
    scopeLabel: "Karışık Soru Turu",
    status,
    items: SAMPLE_GAME_QUESTIONS.slice(0, 10),
    answers: new Map(),
    createdAt: now,
    expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
    idempotencyKeys: new Set(),
    authority: "realtime",
  };
}

function body(sessionId: string, answers: Array<[string, number | null]>, finalizationVersion = 1) {
  return {
    sessionId,
    finalizationVersion,
    source: "realtime-game",
    evidence: { answers: answers.map(([itemId, selectedIndex]) => ({ itemId, selectedIndex, elapsedMs: 1200 })) },
    requestedAt: "2026-11-18T10:00:00.000Z",
  };
}

describe("W11-G internal finalize command route", () => {
  let app: GameAppInstance | undefined;

  afterEach(async () => {
    if (app) await app.close();
    app = undefined;
  });

  async function boot(config: Record<string, unknown>): Promise<string> {
    app = createGameApp({ config: { port: 0, environment: "test", ...config }, verifier: new TestTokenVerifier() });
    const { port } = await app.server.listen(0);
    return `http://localhost:${port}`;
  }

  async function post(url: string, sessionId: string, payload: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(`${url}/v1/internal/game/sessions/${sessionId}/finalize`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(payload),
    });
    return { status: res.status, json: (await res.json()) as RouteJson };
  }

  const callerHeaders = { "x-service-caller": CALLER, "x-service-auth": CREDENTIAL };

  it("the flag defaults to off: loadConfig() without GAME_FINALIZE_COMMAND_ENABLED keeps the route unregistered", async () => {
    const saved = process.env.GAME_FINALIZE_COMMAND_ENABLED;
    try {
      delete process.env.GAME_FINALIZE_COMMAND_ENABLED;
      expect(loadConfig().finalizeCommandEnabled).toBe(false);
      for (const v of ["true", "0", "yes", " 1"]) {
        process.env.GAME_FINALIZE_COMMAND_ENABLED = v;
        expect(loadConfig().finalizeCommandEnabled).toBe(false);
      }
      process.env.GAME_FINALIZE_COMMAND_ENABLED = "1";
      expect(loadConfig().finalizeCommandEnabled).toBe(true);
    } finally {
      if (saved === undefined) delete process.env.GAME_FINALIZE_COMMAND_ENABLED;
      else process.env.GAME_FINALIZE_COMMAND_ENABLED = saved;
    }
  });

  it("(9a) flag unset → the route is absent (404) even for a valid caller", async () => {
    const url = await boot({ finalizeCommandEnabled: false, serviceAuthCallersJson: REGISTRY });
    const s = session();
    await app!.sessionRepo.create(s);
    const res = await post(url, s.id, body(s.id, [[ITEM(0), 0]]), callerHeaders);
    expect(res.status).toBe(404);
    expect((app!.sessionRepo as InMemoryGameSessionRepository).listFinalizations()).toHaveLength(0);
  });

  it("(9b) flag set but no caller registry → 403 for every caller; nothing written", async () => {
    const url = await boot({ finalizeCommandEnabled: true, serviceAuthCallersJson: undefined });
    const s = session();
    await app!.sessionRepo.create(s);
    const attempts: Array<Record<string, string>> = [{}, callerHeaders, { authorization: `Bearer ${CREDENTIAL}` }];
    for (const headers of attempts) {
      const res = await post(url, s.id, body(s.id, [[ITEM(0), 0]]), headers);
      expect([401, 403]).toContain(res.status);
    }
    expect((app!.sessionRepo as InMemoryGameSessionRepository).listFinalizations()).toHaveLength(0);
  });

  it("(9c) flag set + registry: wrong credential / unknown caller → 403; a valid caller → 200 COMMITTED", async () => {
    const url = await boot({ finalizeCommandEnabled: true, serviceAuthCallersJson: REGISTRY });
    const s = session();
    await app!.sessionRepo.create(s);
    expect((await post(url, s.id, body(s.id, [[ITEM(0), 0]]), { ...callerHeaders, "x-service-auth": "wrong" })).status).toBe(403);
    expect((await post(url, s.id, body(s.id, [[ITEM(0), 0]]), { ...callerHeaders, "x-service-caller": "other" })).status).toBe(403);

    const ok = await post(url, s.id, body(s.id, [[ITEM(0), 0], [ITEM(1), 0]]), callerHeaders);
    expect(ok.status).toBe(200);
    expect(isGameCoreFinalizeSessionResponse(ok.json)).toBe(true);
    expect(ok.json).toMatchObject({ sessionId: s.id, finalizationVersion: 1, status: "COMMITTED" });
    expect(ok.json.result.totalScore).toBe(225);

    const replay = await post(url, s.id, body(s.id, [[ITEM(0), 0], [ITEM(1), 0]]), callerHeaders);
    expect(replay.status).toBe(200);
    expect(replay.json.status).toBe("ALREADY_COMMITTED");
    expect(replay.json.result).toEqual(ok.json.result);
    expect(replay.json.evidenceDigest).toBe(ok.json.evidenceDigest);
  });

  it("a malformed caller registry fails startup when the route is enabled (fail closed)", () => {
    expect(() =>
      createGameApp({
        config: { port: 0, environment: "test", finalizeCommandEnabled: true, serviceAuthCallersJson: "{not json" },
        verifier: new TestTokenVerifier(),
      })
    ).toThrow(/GAME_SERVICE_AUTH_CALLERS_JSON is malformed/);
  });

  it("(2) same version, different evidence → 409 FINALIZATION_CONFLICT storedVersion 1; result unchanged; conflict = 1", async () => {
    const url = await boot({ finalizeCommandEnabled: true, serviceAuthCallersJson: REGISTRY });
    const s = session();
    await app!.sessionRepo.create(s);
    const first = await post(url, s.id, body(s.id, [[ITEM(0), 0], [ITEM(1), 0]]), callerHeaders);
    expect(first.status).toBe(200);

    const conflict = await post(url, s.id, body(s.id, [[ITEM(0), 1]]), callerHeaders);
    expect(conflict.status).toBe(409);
    expect(conflict.json.error.code).toBe("CONFLICT");
    expect(conflict.json.error.failure).toMatchObject({ code: "FINALIZATION_CONFLICT", storedVersion: 1 });
    expect(isGameCoreFinalizeSessionFailure(conflict.json.error.failure)).toBe(true);
    expect((await app!.resultRepo.findBySessionId(s.id))?.totalScore).toBe(first.json.result.totalScore);
    expect((app!.sessionRepo as InMemoryGameSessionRepository).listOutbox()).toHaveLength(1);
    expect(app!.finalizeMetrics.snapshot().values).toEqual({ replay: 0, conflict: 1 });
  });

  it("(3) version 2 after version 1 committed → 409 naming version 1", async () => {
    const url = await boot({ finalizeCommandEnabled: true, serviceAuthCallersJson: REGISTRY });
    const s = session();
    await app!.sessionRepo.create(s);
    expect((await post(url, s.id, body(s.id, [[ITEM(0), 0]]), callerHeaders)).status).toBe(200);
    const v2 = await post(url, s.id, body(s.id, [[ITEM(0), 0]], 2), callerHeaders);
    expect(v2.status).toBe(409);
    expect(v2.json.error.failure).toMatchObject({ code: "FINALIZATION_CONFLICT", storedVersion: 1 });
  });

  it("(4) abandoned → 409 SESSION_NOT_FINALIZABLE; (5) unknown itemId → 400 EVIDENCE_INVALID, nothing written; unknown session → 404", async () => {
    const url = await boot({ finalizeCommandEnabled: true, serviceAuthCallersJson: REGISTRY });
    const abandoned = session("abandoned");
    await app!.sessionRepo.create(abandoned);
    const a = await post(url, abandoned.id, body(abandoned.id, [[ITEM(0), 0]]), callerHeaders);
    expect(a.status).toBe(409);
    expect(a.json.error.failure.code).toBe("SESSION_NOT_FINALIZABLE");
    expect(isGameCoreFinalizeSessionFailure(a.json.error.failure)).toBe(true);

    const s = session();
    await app!.sessionRepo.create(s);
    const bad = await post(url, s.id, body(s.id, [[ITEM(0), 0], ["ghost#1", 0]]), callerHeaders);
    expect(bad.status).toBe(400);
    expect(bad.json.error.failure.code).toBe("EVIDENCE_INVALID");
    expect(isGameCoreFinalizeSessionFailure(bad.json.error.failure)).toBe(true);
    const repo = app!.sessionRepo as InMemoryGameSessionRepository;
    expect(repo.listFinalizations()).toHaveLength(0);
    expect(repo.listOutbox()).toHaveLength(0);
    expect(await app!.resultRepo.findBySessionId(s.id)).toBeNull();
    expect((await app!.sessionRepo.findById(s.id))?.status).toBe("active");

    const ghost = randomUUID();
    const nf = await post(url, ghost, body(ghost, [[ITEM(0), 0]]), callerHeaders);
    expect(nf.status).toBe(404);
    expect(nf.json.error.failure.code).toBe("SESSION_NOT_FOUND");
  });

  it("rejects a malformed command with 400 before touching the session", async () => {
    const url = await boot({ finalizeCommandEnabled: true, serviceAuthCallersJson: REGISTRY });
    const s = session();
    await app!.sessionRepo.create(s);
    for (const payload of [
      { ...body(s.id, [[ITEM(0), 0]]), finalizationVersion: 0 },
      { ...body(s.id, [[ITEM(0), 0]]), extra: 1 },
      { ...body(s.id, [[ITEM(0), 0]]), source: "user-finish" },
      body(randomUUID(), [[ITEM(0), 0]]),
    ]) {
      expect((await post(url, s.id, payload, callerHeaders)).status).toBe(400);
    }
    expect((app!.sessionRepo as InMemoryGameSessionRepository).listFinalizations()).toHaveLength(0);
  });
});
