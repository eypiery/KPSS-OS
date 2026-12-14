/**
 * W12-G tests 2 & 3 — `POST /v1/internal/game/realtime-sessions` auth, validation, and server-only projection
 * (WAVE12_EXECUTION_BRIEF §2 D-W12-5, §4 "W12-G" tests 2, 3).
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
import type { ReserveCapableSession } from "../domain/reserve.js";
import { INTERNAL_RESERVE_ROUTE } from "../routes/internal-reserve.js";

const USER_SUB = "7d200000-0000-4000-8000-000000000001";
const USER_TOKEN = "w12g-reserve-user-bearer";
const REALTIME_CALLER = "realtime-game";
const REALTIME_CREDENTIAL = "w12g-pair-credential-realtime";
const OTHER_CALLER = "other-service";
const OTHER_CREDENTIAL = "w12g-pair-credential-other";
const REGISTRY = JSON.stringify({
  [REALTIME_CALLER]: REALTIME_CREDENTIAL,
  [OTHER_CALLER]: OTHER_CREDENTIAL,
});

interface ErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    failure?: { code: string; message: string };
  };
}

describe("W12-G tests 2 & 3 — internal reserve route auth, input validation, and projection", () => {
  let app: GameAppInstance | undefined;

  afterEach(async () => {
    if (app) await app.close();
    app = undefined;
  });

  async function boot(config: Record<string, unknown> = {}): Promise<string> {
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
        serviceAuthCallersJson: REGISTRY,
        ...config,
      } as Record<string, unknown>,
      verifier,
    });
    const { port } = await app.server.listen(0, "127.0.0.1");
    return `http://127.0.0.1:${port}`;
  }

  async function postReserve(
    url: string,
    body: unknown,
    headers: Record<string, string | undefined> = {}
  ) {
    const cleanHeaders = Object.fromEntries(
      Object.entries(headers).filter((entry): entry is [string, string] => entry[1] !== undefined)
    );
    const res = await fetch(`${url}${INTERNAL_RESERVE_ROUTE}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cleanHeaders },
      body: JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json()) as unknown };
  }

  const validBody = (overrides: Record<string, unknown> = {}) => ({
    reserveRequestId: randomUUID(),
    mode: "hizli-tur",
    scope: { mode: "karisik" },
    ...overrides,
  });

  const realtimeHeaders = {
    "x-service-caller": REALTIME_CALLER,
    "x-service-auth": REALTIME_CREDENTIAL,
    Authorization: `Bearer ${USER_TOKEN}`,
  };

  it("(2a) malformed GAME_SERVICE_AUTH_CALLERS_JSON fails startup when reserve route is enabled", () => {
    expect(() =>
      createGameApp({
        config: {
          port: 0,
          environment: "test",
          reserveCommandEnabled: true,
          serviceAuthCallersJson: "{invalid-json",
        } as Record<string, unknown>,
        verifier: new TestTokenVerifier(),
      })
    ).toThrow(/GAME_SERVICE_AUTH_CALLERS_JSON is malformed/);
  });

  it("(2b) missing registry, missing/wrong service secret, or non-realtime caller -> 403", async () => {
    const noRegUrl = await boot({ serviceAuthCallersJson: undefined });
    const noRegRes = await postReserve(noRegUrl, validBody(), realtimeHeaders);
    expect([401, 403]).toContain(noRegRes.status);
    await app!.close();
    app = undefined;

    const url = await boot();
    for (const badServiceHeaders of [
      { Authorization: `Bearer ${USER_TOKEN}` },
      { "x-service-caller": REALTIME_CALLER, "x-service-auth": "wrong-secret", Authorization: `Bearer ${USER_TOKEN}` },
      { "x-service-caller": "unknown-caller", "x-service-auth": REALTIME_CREDENTIAL, Authorization: `Bearer ${USER_TOKEN}` },
      { "x-service-caller": OTHER_CALLER, "x-service-auth": OTHER_CREDENTIAL, Authorization: `Bearer ${USER_TOKEN}` },
    ]) {
      const res = await postReserve(url, validBody(), badServiceHeaders);
      expect(res.status).toBe(403);
    }
  });

  it("(2c) missing or invalid user bearer -> 401", async () => {
    const url = await boot();
    for (const badAuth of [
      { "x-service-caller": REALTIME_CALLER, "x-service-auth": REALTIME_CREDENTIAL },
      { "x-service-caller": REALTIME_CALLER, "x-service-auth": REALTIME_CREDENTIAL, Authorization: "Bearer invalid-token" },
      { "x-service-caller": REALTIME_CALLER, "x-service-auth": REALTIME_CREDENTIAL, Authorization: "Basic abc" },
    ]) {
      const res = await postReserve(url, validBody(), badAuth);
      expect(res.status).toBe(401);
    }
  });

  it("(2d) body carrying userId, missing reserveRequestId, or malformed shape -> 400 RESERVE_INVALID", async () => {
    const url = await boot();
    for (const payload of [
      { ...validBody(), userId: USER_SUB },
      { mode: "hizli-tur", scope: { mode: "karisik" } },
      { ...validBody(), reserveRequestId: "not-a-uuid" },
      { ...validBody(), extraField: true },
      { ...validBody(), mode: "unknown-mode" },
      { ...validBody(), scope: { mode: "ders" } },
    ]) {
      const res = await postReserve(url, payload, realtimeHeaders);
      expect(res.status).toBe(400);
      const err = res.json as ErrorEnvelope;
      expect(err.error.failure?.code).toBe("RESERVE_INVALID");
      expect(isGameCoreReserveRealtimeSessionFailure(err.error.failure)).toBe(true);
    }
  });

  it("(2e) scope with fewer than required questions -> 400 INSUFFICIENT_QUESTIONS", async () => {
    const url = await boot();
    const res = await postReserve(
      url,
      validBody({ scope: { mode: "ders", subjectSlug: "tarih" } }),
      realtimeHeaders
    );
    expect(res.status).toBe(400);
    const err = res.json as ErrorEnvelope;
    expect(err.error.failure?.code).toBe("INSUFFICIENT_QUESTIONS");
    expect(isGameCoreReserveRealtimeSessionFailure(err.error.failure)).toBe(true);
  });

  it("(3) valid request -> 201, authority = 'realtime', userId from verified sub, serverAnswerKey projection", async () => {
    const url = await boot();
    const reserveRequestId = randomUUID();
    const res = await postReserve(url, validBody({ reserveRequestId }), realtimeHeaders);

    expect(res.status).toBe(201);
    expect(isGameCoreReserveRealtimeSessionResponse(res.json)).toBe(true);

    const body = res.json as GameCoreReserveRealtimeSessionResponse;
    expect(body.mode).toBe("hizli-tur");
    expect(body.scope).toEqual({ mode: "karisik" });
    expect(body.items).toHaveLength(10);

    for (const item of body.items) {
      const raw = item as unknown as Record<string, unknown>;
      expect(raw.correctIndex).toBeUndefined();
      expect(raw.explanation).toBeUndefined();
      expect(Number.isInteger(item.serverAnswerKey.correctIndex)).toBe(true);
    }

    const stored = (await app!.sessionRepo.findById(body.sessionId)) as ReserveCapableSession | null;
    expect(stored).not.toBeNull();
    expect(stored!.userId).toBe(USER_SUB);
    expect(stored!.authority).toBe("realtime");
    expect(stored!.reserveRequestId).toBe(reserveRequestId);
    expect(stored!.status).toBe("active");
  });
});
