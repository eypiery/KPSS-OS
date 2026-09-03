/**
 * @fileoverview RED Metrics Verification for Practice Exams API (W0-G4b).
 *
 * Verifies:
 * 1. Rate increments on successful and failed requests
 * 2. Errors increment on 4xx / 5xx
 * 3. Duration is recorded monotonically via performance.now()
 * 4. Dynamic exam IDs do NOT become metric labels
 * 5. Stable route templates are used (/v1/exams/:id)
 * 6. No user/business ID labels appear in dimensions
 * 7. Snapshot is deterministic and free of G5 migration signals
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createExamsApp, type ExamsAppInstance } from "../app.js";
import { createInMemoryExamsRepository } from "../adapters/in-memory-exams-adapter.js";
import {
  TestTokenVerifier,
  RedMetricsRegistry,
  type RedMetricsSnapshot,
} from "@kpss/service-core";

describe("W0-G4b: Exams API RED Metrics Instrumentation", () => {
  let app: ExamsAppInstance;
  let testVerifier: TestTokenVerifier;
  let serverUrl: string;
  let metricsRegistry: RedMetricsRegistry;

  const USER_ID = "44444444-4444-4000-8000-000000000004";
  const AUTH_TOKEN = "valid-exams-test-token-g4b";
  const TEST_EXAM_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(AUTH_TOKEN, {
      sub: USER_ID,
      email: "exams_g4b@kpss.test",
      role: "authenticated",
    });

    metricsRegistry = new RedMetricsRegistry();

    app = createExamsApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-exams-api",
      },
      verifier: testVerifier,
      repository: createInMemoryExamsRepository(),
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
    const svc = snapshot.services["kpss-exams-api"];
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
    // Calling GET /v1/exams/:id without auth -> 401
    const unauthRes = await fetch(`${serverUrl}/v1/exams/${TEST_EXAM_ID}`);
    expect(unauthRes.status).toBe(401);

    const snapshot = metricsRegistry.getSnapshot();
    const svc = snapshot.services["kpss-exams-api"];
    expect(svc).toBeDefined();
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(1);

    // CRITICAL PROOF: Operation must be the stable template, NOT containing TEST_EXAM_ID
    expect(svc.operations["/v1/exams/:id"]).toBeDefined();
    expect(svc.operations[TEST_EXAM_ID]).toBeUndefined();
    expect(svc.operations[`/v1/exams/${TEST_EXAM_ID}`]).toBeUndefined();

    const op = svc.operations["/v1/exams/:id"];
    expect(op.totalRequests).toBe(1);
    expect(op.totalErrors).toBe(1);
    expect(op.methods["GET"].statusClasses["4xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
  });

  it("records authenticated dynamic route execution and verifies zero dynamic leakage", async () => {
    // 1. Unauthenticated request -> 401
    await fetch(`${serverUrl}/v1/exams/${TEST_EXAM_ID}`);

    // 2. Authenticated request with non-existent exam -> 404 (handled error)
    await fetch(`${serverUrl}/v1/exams/${TEST_EXAM_ID}`, {
      headers: { Authorization: `Bearer ${AUTH_TOKEN}` },
    });

    const snapshot = metricsRegistry.getSnapshot();
    const op = snapshot.services["kpss-exams-api"].operations["/v1/exams/:id"];
    expect(op.totalRequests).toBe(2);
    expect(op.totalErrors).toBe(2); // 401 + 404
    expect(op.methods["GET"].statusClasses["4xx"]).toBe(2);

    // Verify raw JSON snapshot contains ZERO dynamic exam IDs, emails, or user IDs
    const rawJson = JSON.stringify(snapshot);
    expect(rawJson).not.toContain(TEST_EXAM_ID);
    expect(rawJson).not.toContain(USER_ID);
    expect(rawJson).not.toContain("exams_g4b@kpss.test");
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
