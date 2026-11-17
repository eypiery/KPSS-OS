/**
 * W11-G — user `POST /v1/sessions/:id/finish` delegates to `FinalizeGameSession` (WAVE11_EXECUTION_BRIEF §4 W11-G
 * tests 1, 11, 13) and the outbox envelope conforms to W11-C's `game.session.completed` v1 schema.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { TestTokenVerifier } from "@kpss/service-core";
import {
  hasGameSessionCompletedAggregateIdentity,
  validateGameSessionCompletedV1Event,
  type FinishGameSessionResponse,
  type StartGameSessionResponse,
} from "@kpss/contracts";
import { loadRegistry } from "../../../../contracts/codegen/registry.mjs";
import { createGameApp, type GameAppInstance } from "../app.js";
import type { InMemoryGameSessionRepository } from "../domain/repository.js";
import { GAME_OUTBOX_ENVELOPE_MAX_BYTES } from "../events/game-outbox.js";

const SCHEMA_ID = "https://contracts.kpss-os.dev/schema/events/game-session-completed.v1.json";
const USER = "7c000000-0000-4000-8000-000000000001";
const TOKEN = "w11g-route-token";

type Validate = ((v: unknown) => boolean) & { errors?: unknown };

describe("W11-G user /finish → FinalizeGameSession (HTTP)", () => {
  let app: GameAppInstance;
  let url: string;
  let validateEvent: Validate;

  const auth = { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` };

  async function start(): Promise<StartGameSessionResponse> {
    const res = await fetch(`${url}/v1/sessions`, { method: "POST", headers: auth, body: JSON.stringify({ scope: { mode: "karisik" } }) });
    expect(res.status).toBe(200);
    return (await res.json()) as StartGameSessionResponse;
  }

  async function answer(sessionId: string, itemId: string, selectedIndex: number | null, elapsedMs = 1000) {
    const res = await fetch(`${url}/v1/sessions/${sessionId}/answers`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ itemId, selectedIndex, elapsedMs }),
    });
    expect(res.status).toBe(200);
  }

  async function finish(sessionId: string): Promise<{ status: number; text: string }> {
    const res = await fetch(`${url}/v1/sessions/${sessionId}/finish`, { method: "POST", headers: auth, body: "{}" });
    return { status: res.status, text: await res.text() };
  }

  beforeAll(async () => {
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(TOKEN, { sub: USER, email: "w11g@kpss.test", role: "authenticated" });
    app = createGameApp({ config: { port: 0, environment: "test" }, verifier });
    const { port } = await app.server.listen(0);
    url = `http://localhost:${port}`;

    const reg = (await loadRegistry()) as { modules: Array<{ id: string; doc: object }> };
    expect(reg.modules.some((m) => m.id === SCHEMA_ID), "game.session.completed v1 is registered (W11-C)").toBe(true);
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    for (const mod of reg.modules) ajv.addSchema(mod.doc);
    const v = ajv.getSchema(SCHEMA_ID) as Validate | undefined;
    if (!v) throw new Error(`${SCHEMA_ID} is not compilable`);
    validateEvent = v;
  });

  afterAll(async () => {
    await app.close();
  });

  it("(1) /finish twice → byte-identical bodies, 1 result, 1 finalization, 1 outbox row, replay counter = 1", async () => {
    const s = await start();
    await answer(s.sessionId, s.items[0]!.itemId, 0);
    const before = app.finalizeMetrics.snapshot().values.replay;

    const a = await finish(s.sessionId);
    const b = await finish(s.sessionId);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(b.text).toBe(a.text);
    const body = JSON.parse(a.text) as FinishGameSessionResponse;
    expect(body.status).toBe("completed");
    expect(body.completedAt).toBe(body.result.createdAt);

    const repo = app.sessionRepo as InMemoryGameSessionRepository;
    expect(repo.listFinalizations().filter((f) => f.sessionId === s.sessionId)).toHaveLength(1);
    expect(repo.listOutbox().filter((r) => r.aggregateId === s.sessionId)).toHaveLength(1);
    expect((await app.resultRepo.findByUserId(USER)).filter((r) => r.sessionId === s.sessionId)).toHaveLength(1);
    expect(app.finalizeMetrics.snapshot().values.replay - before).toBe(1);
  });

  it("(11) the outbox envelope validates against W11-C's schema and predicate and is <= 8192 bytes", async () => {
    const s = await start();
    await answer(s.sessionId, s.items[0]!.itemId, 0);
    await answer(s.sessionId, s.items[1]!.itemId, 1);
    const res = await fetch(`${url}/v1/sessions/${s.sessionId}/finish`, {
      method: "POST",
      headers: { ...auth, "x-correlation-id": "w11g-corr-1" },
      body: "{}",
    });
    expect(res.status).toBe(200);
    const finished = (await res.json()) as FinishGameSessionResponse;

    const row = (app.sessionRepo as InMemoryGameSessionRepository).listOutbox().find((r) => r.aggregateId === s.sessionId)!;
    expect(row).toBeDefined();
    expect(row.eventType).toBe("game.session.completed");
    expect(row.eventId).toBe(row.envelope.eventId);
    expect(validateEvent(row.envelope), JSON.stringify(validateEvent.errors)).toBe(true);
    expect(validateGameSessionCompletedV1Event(row.envelope)).toBe(true);
    expect(hasGameSessionCompletedAggregateIdentity(row.envelope)).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(row.envelope), "utf8")).toBeLessThanOrEqual(GAME_OUTBOX_ENVELOPE_MAX_BYTES);
    expect(row.envelope.payload).toEqual({
      sessionId: s.sessionId,
      userId: USER,
      mode: "hizli-tur",
      finalizationVersion: 1,
      totalScore: finished.result.totalScore,
      correctCount: 1,
      wrongCount: 1,
      isPerfect: false,
      durationMs: 2000,
      completedAt: finished.completedAt,
    });
    expect(row.envelope.correlationId).toBe("w11g-corr-1");
    // The answer key never leaves the service in the event.
    expect(JSON.stringify(row.envelope)).not.toMatch(/correctIndex|correctAnswer|explanation/);
  });

  it("(13) a fully answered session (completed, no result) finalizes via /finish with the pre-Wave-11 score", async () => {
    const s = await start();
    const picks: Array<number | null> = [0, 0, 1, 0, 0, 0, null, 0, 0, 0];
    for (let i = 0; i < picks.length; i++) await answer(s.sessionId, s.items[i]!.itemId, picks[i]!, 1000);
    const get = await fetch(`${url}/v1/sessions/${s.sessionId}`, { headers: auth });
    expect(((await get.json()) as { status: string }).status).toBe("completed");

    const { status, text } = await finish(s.sessionId);
    expect(status).toBe(200);
    expect((JSON.parse(text) as FinishGameSessionResponse).result).toMatchObject({
      correctCount: 8,
      wrongCount: 2,
      accuracy: 80,
      bestCombo: 3,
      basePoints: 800,
      comboPoints: 175,
      perfectBonus: 0,
      totalScore: 975,
      isPerfect: false,
      durationMs: 10000,
    });
  });

  it("an abandoned session → 409 with the SESSION_NOT_FINALIZABLE failure detail", async () => {
    const s = await start();
    const stored = (await app.sessionRepo.findById(s.sessionId))!;
    const abandonedId = "7c000000-0000-4000-8000-0000000000ab";
    await app.sessionRepo.create({ ...stored, id: abandonedId, status: "abandoned" });
    const { status, text } = await finish(abandonedId);
    expect(status).toBe(409);
    const body = JSON.parse(text) as { error: { code: string; failure: { code: string } } };
    expect(body.error.code).toBe("CONFLICT");
    expect(body.error.failure).toEqual({ code: "SESSION_NOT_FINALIZABLE", message: 'A session in status "abandoned" cannot be finalized.' });
  });
});
