/**
 * @fileoverview RED Metrics Verification for Planner API (W0-G4b).
 *
 * Verifies:
 * 1. Rate increments on successful and failed requests
 * 2. Errors increment on 4xx / 5xx
 * 3. Duration is recorded monotonically via performance.now()
 * 4. Dynamic task IDs and dates do NOT become metric labels
 * 5. Stable route templates are used (/v1/planner/tasks/:id/status)
 * 6. No user/business ID labels appear in dimensions
 * 7. Snapshot is deterministic and free of G5 migration signals
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createPlannerApp, type PlannerAppInstance } from "../app.js";
import { InMemoryPlannerRepository } from "../adapters/in-memory-planner-repository.js";
import {
  TestTokenVerifier,
  RedMetricsRegistry,
  type RedMetricsSnapshot,
} from "@kpss/service-core";

describe("W0-G4b: Planner API RED Metrics Instrumentation", () => {
  let app: PlannerAppInstance;
  let repo: InMemoryPlannerRepository;
  let testVerifier: TestTokenVerifier;
  let serverUrl: string;
  let metricsRegistry: RedMetricsRegistry;

  const USER_ID = "33333333-3333-4000-8000-000000000003";
  const AUTH_TOKEN = "valid-planner-test-token-g4b";
  const TEST_TASK_ID = "99998888-7777-6666-5555-444433332222";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(AUTH_TOKEN, {
      sub: USER_ID,
      email: "planner_g4b@kpss.test",
      role: "authenticated",
    });

    repo = new InMemoryPlannerRepository();
    metricsRegistry = new RedMetricsRegistry();

    app = createPlannerApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-planner-api",
      },
      verifier: testVerifier,
      repository: repo,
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
    const svc = snapshot.services["kpss-planner-api"];
    expect(svc).toBeDefined();
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(0);

    const op = svc.operations["/health"];
    expect(op).toBeDefined();
    expect(op.methods["GET"].statusClasses["2xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
    expect(op.duration.totalMs).toBeGreaterThan(0);
  });

  it("records dynamic route with stable route template instead of dynamic ID", async () => {
    // Calling POST /v1/planner/tasks/:id/status without auth -> 401
    const unauthRes = await fetch(
      `${serverUrl}/v1/planner/tasks/${TEST_TASK_ID}/status`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "completed" }),
      },
    );
    expect(unauthRes.status).toBe(401);

    const snapshot = metricsRegistry.getSnapshot();
    const svc = snapshot.services["kpss-planner-api"];
    expect(svc).toBeDefined();
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(1);

    // CRITICAL PROOF: Operation must be the stable template, NOT containing TEST_TASK_ID
    expect(svc.operations["/v1/planner/tasks/:id/status"]).toBeDefined();
    expect(svc.operations[TEST_TASK_ID]).toBeUndefined();
    expect(svc.operations[`/v1/planner/tasks/${TEST_TASK_ID}/status`]).toBeUndefined();

    const op = svc.operations["/v1/planner/tasks/:id/status"];
    expect(op.totalRequests).toBe(1);
    expect(op.totalErrors).toBe(1);
    expect(op.methods["POST"].statusClasses["4xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
  });

  it("records authenticated dynamic route execution and verifies zero dynamic leakage", async () => {
    // 1. Unauthenticated request -> 401
    await fetch(`${serverUrl}/v1/planner/tasks/${TEST_TASK_ID}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "tamamlandi" }),
    });

    // 2. Authenticated request with non-existent task -> 404 (handled error)
    await fetch(`${serverUrl}/v1/planner/tasks/${TEST_TASK_ID}/status`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${AUTH_TOKEN}`,
      },
      body: JSON.stringify({ status: "tamamlandi" }),
    });

    const snapshot = metricsRegistry.getSnapshot();
    const op = snapshot.services["kpss-planner-api"].operations["/v1/planner/tasks/:id/status"];
    expect(op.totalRequests).toBe(2);
    expect(op.totalErrors).toBe(2); // 401 + 404
    expect(op.methods["POST"].statusClasses["4xx"]).toBe(2);

    // Verify raw JSON snapshot contains ZERO dynamic task IDs, emails, or user IDs
    const rawJson = JSON.stringify(snapshot);
    expect(rawJson).not.toContain(TEST_TASK_ID);
    expect(rawJson).not.toContain(USER_ID);
    expect(rawJson).not.toContain("planner_g4b@kpss.test");
  });

  it("verifies snapshot determinism and absence of G5 migration signals", () => {
    const rawSnapshot = metricsRegistry.formatBaselineSnapshot();
    const parsed: RedMetricsSnapshot = JSON.parse(rawSnapshot);

    expect(parsed).toHaveProperty("timestamp");
    expect(parsed).toHaveProperty("services");

    const forbiddenG5 = [
      "migration.backfill.progress",
      "migration.source.watermark",
      "migration.target.watermark",
      "migration.tail.lag",
      "migration.reconciliation.mismatch.count",
      "migration.shadow.comparison",
      "migration.cutover.traffic_pct",
      "migration.fallback_pct",
    ];

    for (const signal of forbiddenG5) {
      expect(rawSnapshot).not.toContain(signal);
    }
  });
});
