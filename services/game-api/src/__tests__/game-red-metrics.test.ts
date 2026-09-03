/**
 * @fileoverview RED Metrics verification for Game API (W0-G4e).
 *
 * Proves, on the common `@kpss/service-core` HTTP request seam:
 *   1. success observation (2xx) with a monotonic duration
 *   2. failure observation (4xx / auth-rejected) increments errors
 *   3. duration histogram is populated
 *   4. the OPERATION key is the stable registered route template
 *      (`/v1/sessions/:id`, `/v1/sessions/:id/answers`, ...)
 *   5. game / session / match / participant / user IDs never enter an operation
 *      key or the snapshot at all
 *
 * Session / game business semantics are not altered — the middleware only observes.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RedMetricsRegistry, TestTokenVerifier } from "@kpss/service-core";
import { createGameApp, type GameAppInstance } from "../app.js";

const SERVICE = "kpss-game-api";
const USER_ID = "aaaabbbb-cccc-4ddd-8eee-ffff00001111";
const AUTH_TOKEN = "valid-game-red-test-token";
const SECRET_SESSION_ID = "5f9c2a10-0000-4000-8000-deadbeef0001";
const SECRET_MATCH_ID = "match-super-secret-77";

describe("W0-G4e: Game API RED metrics", () => {
  let app: GameAppInstance;
  let baseUrl: string;
  let registry: RedMetricsRegistry;

  beforeAll(async () => {
    registry = new RedMetricsRegistry();
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(AUTH_TOKEN, { sub: USER_ID, email: "game_red@kpss.test", role: "authenticated" });

    app = createGameApp({
      config: { port: 0, environment: "test", serviceName: SERVICE },
      verifier,
      metricsRegistry: registry,
    });
    const { port } = await app.server.listen(0);
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => registry.reset());

  it("records a successful GET (2xx) with a duration", async () => {
    const res = await fetch(`${baseUrl}/v1/meta`);
    expect(res.status).toBe(200);

    const svc = registry.getSnapshot().services[SERVICE];
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(0);
    const op = svc.operations["/v1/meta"];
    expect(op.methods.GET.statusClasses["2xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
    expect(op.duration.totalMs).toBeGreaterThan(0);
  });

  it("records an auth-rejected dynamic route under its stable template, not the session id", async () => {
    const res = await fetch(`${baseUrl}/v1/sessions/${SECRET_SESSION_ID}`);
    expect(res.status).toBe(401);

    const svc = registry.getSnapshot().services[SERVICE];
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(1);

    expect(svc.operations["/v1/sessions/:id"]).toBeDefined();
    expect(svc.operations[`/v1/sessions/${SECRET_SESSION_ID}`]).toBeUndefined();
    expect(svc.operations[SECRET_SESSION_ID]).toBeUndefined();

    const op = svc.operations["/v1/sessions/:id"];
    expect(op.methods.GET.statusClasses["4xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
  });

  it("records an authenticated-but-not-found dynamic route (4xx) under the same template", async () => {
    const res = await fetch(`${baseUrl}/v1/sessions/${SECRET_SESSION_ID}`, {
      headers: { Authorization: `Bearer ${AUTH_TOKEN}` },
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);

    const op = registry.getSnapshot().services[SERVICE].operations["/v1/sessions/:id"];
    expect(op.totalRequests).toBe(1);
    expect(op.totalErrors).toBe(1);
  });

  it("collapses the nested :id/answers and :id/finish routes to their templates", async () => {
    await fetch(`${baseUrl}/v1/sessions/${SECRET_SESSION_ID}/answers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId: SECRET_MATCH_ID }),
    });
    await fetch(`${baseUrl}/v1/sessions/${SECRET_SESSION_ID}/finish`, { method: "POST" });

    const ops = Object.keys(registry.getSnapshot().services[SERVICE].operations);
    expect(ops).toContain("/v1/sessions/:id/answers");
    expect(ops).toContain("/v1/sessions/:id/finish");
    expect(ops.some((k) => k.includes(SECRET_SESSION_ID))).toBe(false);
  });

  it("the snapshot never contains a session/match/user id or auth token", async () => {
    await fetch(`${baseUrl}/v1/sessions/${SECRET_SESSION_ID}`, {
      headers: { Authorization: `Bearer ${AUTH_TOKEN}` },
    });
    await fetch(`${baseUrl}/v1/sessions/${SECRET_SESSION_ID}/answers`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId: SECRET_MATCH_ID }),
    });

    const raw = registry.formatBaselineSnapshot();
    expect(raw).not.toContain(SECRET_SESSION_ID);
    expect(raw).not.toContain(SECRET_MATCH_ID);
    expect(raw).not.toContain(USER_ID);
    expect(raw).not.toContain(AUTH_TOKEN);
    expect(raw).not.toContain("game_red@kpss.test");

    // no G5 migration signals bled into the RED snapshot
    for (const g5 of ["migration.backfill", "migration.shadow", "migration.reconciliation", "watermark", "tail.lag"]) {
      expect(raw).not.toContain(g5);
    }
  });

  it("does not change session semantics — meta still returns the service DTO", async () => {
    const res = await fetch(`${baseUrl}/v1/meta`);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toHaveProperty("service");
  });
});
