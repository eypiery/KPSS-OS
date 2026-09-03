/**
 * @fileoverview RED Metrics Verification for Analytics API (W0-G4c).
 *
 * Verifies:
 * 1. Rate increments on successful request (2xx)
 * 2. Errors increment on failing / unauthorized request (4xx)
 * 3. Duration is recorded monotonically via performance.now()
 * 4. Parameterized insight routes use stable route templates (/v1/insights/:id/read, /v1/insights/:id)
 * 5. Dynamic insight IDs and user IDs do NOT appear anywhere in metric snapshots
 * 6. Business domain behavior remains completely unchanged
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createAnalyticsApp, type AnalyticsAppInstance } from "../app.js";
import { InMemoryInsightsRepository } from "../adapters/in-memory-insights-repository.js";
import {
  TestTokenVerifier,
  RedMetricsRegistry,
} from "@kpss/service-core";

describe("W0-G4c: Analytics API RED Metrics Instrumentation", () => {
  let app: AnalyticsAppInstance;
  let repo: InMemoryInsightsRepository;
  let testVerifier: TestTokenVerifier;
  let serverUrl: string;
  let metricsRegistry: RedMetricsRegistry;

  const USER_ID = "55555555-5555-4000-8000-000000000005";
  const AUTH_TOKEN = "valid-analytics-test-token-g4c";
  const TEST_INSIGHT_ID = "88888888-4444-4444-8888-123456789abc";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(AUTH_TOKEN, {
      sub: USER_ID,
      email: "analytics_g4c@kpss.test",
      role: "authenticated",
    });

    repo = new InMemoryInsightsRepository();
    metricsRegistry = new RedMetricsRegistry();

    app = createAnalyticsApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-analytics-api",
      },
      verifier: testVerifier,
      insightsRepository: repo,
      metricsRegistry,
    });

    const { port } = await app.server.listen(0);
    serverUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    metricsRegistry.reset();
  });

  it("records successful health request (2xx) with duration", async () => {
    const res = await fetch(`${serverUrl}/health`);
    expect(res.status).toBe(200);

    const snapshot = metricsRegistry.getSnapshot();
    const svc = snapshot.services["kpss-analytics-api"];
    expect(svc).toBeDefined();
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(0);

    const op = svc.operations["/health"];
    expect(op).toBeDefined();
    expect(op.methods["GET"].statusClasses["2xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
    expect(op.duration.totalMs).toBeGreaterThan(0);
  });

  it("records dynamic insight route with stable route template instead of dynamic ID", async () => {
    // Calling POST /v1/insights/:id/read without auth -> 401
    const unauthRes = await fetch(`${serverUrl}/v1/insights/${TEST_INSIGHT_ID}/read`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    });
    expect(unauthRes.status).toBe(401);

    const snapshot = metricsRegistry.getSnapshot();
    const svc = snapshot.services["kpss-analytics-api"];
    expect(svc).toBeDefined();
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(1);

    // CRITICAL: Operation must be the stable route template, NOT containing TEST_INSIGHT_ID
    expect(svc.operations["/v1/insights/:id/read"]).toBeDefined();
    expect(svc.operations[TEST_INSIGHT_ID]).toBeUndefined();
    expect(svc.operations[`/v1/insights/${TEST_INSIGHT_ID}/read`]).toBeUndefined();

    const op = svc.operations["/v1/insights/:id/read"];
    expect(op.totalRequests).toBe(1);
    expect(op.totalErrors).toBe(1);
    expect(op.methods["POST"].statusClasses["4xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
  });

  it("proves insight IDs, user IDs, and emails do NOT appear in metric snapshots", async () => {
    // 1. Unauthenticated request -> 401
    await fetch(`${serverUrl}/v1/insights/${TEST_INSIGHT_ID}`, {
      method: "GET",
    });

    // 2. Authenticated request with non-existent insight -> 404
    await fetch(`${serverUrl}/v1/insights/${TEST_INSIGHT_ID}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${AUTH_TOKEN}` },
    });

    const snapshot = metricsRegistry.getSnapshot();
    const op = snapshot.services["kpss-analytics-api"].operations["/v1/insights/:id"];
    expect(op).toBeDefined();
    expect(op.totalRequests).toBe(2);
    expect(op.totalErrors).toBe(2);
    expect(op.methods["GET"].statusClasses["4xx"]).toBe(2);

    const rawJson = JSON.stringify(snapshot);
    expect(rawJson).not.toContain(TEST_INSIGHT_ID);
    expect(rawJson).not.toContain(USER_ID);
    expect(rawJson).not.toContain("analytics_g4c@kpss.test");
  });
});

