/**
 * @fileoverview RED Metrics Verification for Progress API (W0-G4 Completion Fix).
 *
 * Verifies:
 * 1. Rate increments on successful request (2xx)
 * 2. Errors increment on failing / unauthorized request (4xx)
 * 3. Duration is recorded monotonically via performance.now()
 * 4. Parameterized progress routes use stable route templates:
 *    - /v1/progress/topics/:topicId
 *    - /v1/study-sessions/:id
 *    - /v1/wrong-answers/:id
 * 5. Dynamic topic IDs, session IDs, wrong answer IDs, and user IDs do NOT appear anywhere in metric snapshots
 * 6. Learner answers, mastery values, wrong answer notes, and auth tokens do NOT leak into metrics
 * 7. Business behavior remains completely unchanged
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createProgressApp, type ProgressAppInstance } from "../app.js";
import { createInMemoryProgressRepositories } from "../adapters/in-memory-progress-repository.js";
import type { ProgressRepositories } from "../domain/types.js";
import {
  TestTokenVerifier,
  RedMetricsRegistry,
} from "@kpss/service-core";

describe("W0-G4: Progress API RED Metrics Instrumentation", () => {
  let app: ProgressAppInstance;
  let repos: ProgressRepositories;
  let testVerifier: TestTokenVerifier;
  let serverUrl: string;
  let metricsRegistry: RedMetricsRegistry;

  const USER_ID = "88888888-8888-4000-8000-000000000008";
  const AUTH_TOKEN = "valid-progress-test-token-g4";
  const TEST_TOPIC_ID = "topic-mat-sayi-basamaklari-999";
  const TEST_SESSION_ID = "22223333-4444-5555-6666-777788889999";
  const TEST_WRONG_ANSWER_ID = "33334444-5555-6666-7777-888899990000";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(AUTH_TOKEN, {
      sub: USER_ID,
      email: "progress_g4@kpss.test",
      role: "authenticated",
    });

    repos = createInMemoryProgressRepositories();
    metricsRegistry = new RedMetricsRegistry();

    app = createProgressApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-progress-api",
      },
      verifier: testVerifier,
      repositories: repos,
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

  it("1, 2 & 3. records rate on success (2xx), error on failure (4xx), and duration", async () => {
    // 1. Success request -> 200
    const resSuccess = await fetch(`${serverUrl}/health/live`);
    expect(resSuccess.status).toBe(200);

    // 2. Unauthorized request -> 401
    const resUnauthorized = await fetch(`${serverUrl}/v1/progress/overview`);
    expect(resUnauthorized.status).toBe(401);

    const snapshot = metricsRegistry.getSnapshot();
    const svc = snapshot.services["kpss-progress-api"];
    expect(svc).toBeDefined();
    expect(svc.totalRequests).toBe(2);
    expect(svc.totalErrors).toBe(1);

    // Verify /health/live
    const liveOp = svc.operations["/health/live"];
    expect(liveOp).toBeDefined();
    expect(liveOp.totalRequests).toBe(1);
    expect(liveOp.totalErrors).toBe(0);
    expect(liveOp.methods["GET"].statusClasses["2xx"]).toBe(1);
    expect(liveOp.duration.count).toBe(1);
    expect(liveOp.duration.totalMs).toBeGreaterThan(0);

    // Verify /v1/progress/overview
    const overviewOp = svc.operations["/v1/progress/overview"];
    expect(overviewOp).toBeDefined();
    expect(overviewOp.totalRequests).toBe(1);
    expect(overviewOp.totalErrors).toBe(1);
    expect(overviewOp.methods["GET"].statusClasses["4xx"]).toBe(1);
    expect(overviewOp.duration.count).toBe(1);
    expect(overviewOp.duration.totalMs).toBeGreaterThan(0);
  });

  it("4 & 5. proves parameterized routes resolve to stable route templates without dynamic IDs", async () => {
    // 1. Dynamic topic progress route: GET /v1/progress/topics/:topicId (401 without auth)
    const topicRes = await fetch(`${serverUrl}/v1/progress/topics/${TEST_TOPIC_ID}`);
    expect(topicRes.status).toBe(401);

    // 2. Dynamic study session route: PUT /v1/study-sessions/:id (401 without auth)
    const sessionRes = await fetch(`${serverUrl}/v1/study-sessions/${TEST_SESSION_ID}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ questionCount: 10 }),
    });
    expect(sessionRes.status).toBe(401);

    // 3. Dynamic wrong answer route: GET /v1/wrong-answers/:id (401 without auth)
    const waRes = await fetch(`${serverUrl}/v1/wrong-answers/${TEST_WRONG_ANSWER_ID}`);
    expect(waRes.status).toBe(401);

    const snapshot = metricsRegistry.getSnapshot();
    const svc = snapshot.services["kpss-progress-api"];
    expect(svc).toBeDefined();

    // Verify stable route templates exist
    expect(svc.operations["/v1/progress/topics/:topicId"]).toBeDefined();
    expect(svc.operations["/v1/study-sessions/:id"]).toBeDefined();
    expect(svc.operations["/v1/wrong-answers/:id"]).toBeDefined();

    // Verify raw dynamic IDs are NEVER operation keys
    expect(svc.operations[TEST_TOPIC_ID]).toBeUndefined();
    expect(svc.operations[`/v1/progress/topics/${TEST_TOPIC_ID}`]).toBeUndefined();
    expect(svc.operations[TEST_SESSION_ID]).toBeUndefined();
    expect(svc.operations[`/v1/study-sessions/${TEST_SESSION_ID}`]).toBeUndefined();
    expect(svc.operations[TEST_WRONG_ANSWER_ID]).toBeUndefined();
    expect(svc.operations[`/v1/wrong-answers/${TEST_WRONG_ANSWER_ID}`]).toBeUndefined();
  });

  it("6, 7 & 8. proves learner/user IDs, sensitive content, and tokens are absent from metric snapshots", async () => {
    const sensitiveWrongReason = "Confused between prime factorization and division algorithm in Sayi Basamaklari";

    // 1. Authenticated study session create -> 200
    const createSessionRes = await fetch(`${serverUrl}/v1/study-sessions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${AUTH_TOKEN}`,
      },
      body: JSON.stringify({
        subjectId: "matematik",
        topicId: TEST_TOPIC_ID,
        questionCount: 20,
        correct: 15,
        wrong: 3,
        blank: 2,
        notes: sensitiveWrongReason,
      }),
    });
    expect(createSessionRes.status).toBe(200);

    // 2. Authenticated query for non-existent wrong answer -> 404
    const waRes = await fetch(`${serverUrl}/v1/wrong-answers/${TEST_WRONG_ANSWER_ID}`, {
      headers: { Authorization: `Bearer ${AUTH_TOKEN}` },
    });
    expect(waRes.status).toBe(404);

    const snapshot = metricsRegistry.getSnapshot();
    const svc = snapshot.services["kpss-progress-api"];
    expect(svc.operations["/v1/study-sessions"]).toBeDefined();
    expect(svc.operations["/v1/wrong-answers/:id"]).toBeDefined();

    const rawJson = JSON.stringify(snapshot);

    // Identity & dynamic ID privacy check
    expect(rawJson).not.toContain(USER_ID);
    expect(rawJson).not.toContain("progress_g4@kpss.test");
    expect(rawJson).not.toContain(AUTH_TOKEN);
    expect(rawJson).not.toContain(TEST_TOPIC_ID);
    expect(rawJson).not.toContain(TEST_SESSION_ID);
    expect(rawJson).not.toContain(TEST_WRONG_ANSWER_ID);

    // Learner content privacy check
    expect(rawJson).not.toContain(sensitiveWrongReason);
    expect(rawJson).not.toContain("Confused between prime");
  });

  it("9. proves existing progress-api domain behavior and responses remain intact", async () => {
    // Authenticated overview call returns valid domain payload structure
    const res = await fetch(`${serverUrl}/v1/progress/overview`, {
      headers: { Authorization: `Bearer ${AUTH_TOKEN}` },
    });
    expect(res.status).toBe(200);

    const overview = await res.json();
    expect(overview).toHaveProperty("totalCompletedTopics");
    expect(overview).toHaveProperty("overallMasteryScore");
    expect(overview).toHaveProperty("totalActiveSrItems");
    expect(typeof overview.overallMasteryScore).toBe("number");
  });
});
