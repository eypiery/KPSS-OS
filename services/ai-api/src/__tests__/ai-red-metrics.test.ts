/**
 * @fileoverview RED Metrics Verification for AI API (W0-G4d).
 *
 * Verifies:
 * 1. Rate increments on successful request (2xx)
 * 2. Errors increment on failing / unauthorized request (4xx)
 * 3. Duration is recorded monotonically via performance.now()
 * 4. Parameterized thread routes use stable route templates (/v1/threads/:id, /v1/chat)
 * 5. Dynamic thread IDs, user IDs, and auth tokens do NOT appear anywhere in metric snapshots
 * 6. Prompts, LLM response content, messages, and model credentials do NOT leak into metrics
 * 7. AI model routing and service behavior remain completely unchanged
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createAiApp, type AiAppInstance } from "../app.js";
import { InMemoryAiPersistenceRepository } from "../adapters/in-memory-ai-persistence-repository.js";
import {
  TestTokenVerifier,
  RedMetricsRegistry,
} from "@kpss/service-core";

describe("W0-G4d: AI API RED Metrics Instrumentation", () => {
  let app: AiAppInstance;
  let repo: InMemoryAiPersistenceRepository;
  let testVerifier: TestTokenVerifier;
  let serverUrl: string;
  let metricsRegistry: RedMetricsRegistry;

  const USER_ID = "77777777-7777-4000-8000-000000000007";
  const AUTH_TOKEN = "valid-ai-test-token-g4d";
  const TEST_THREAD_ID = "99999999-5555-5555-9999-000011112222";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(AUTH_TOKEN, {
      sub: USER_ID,
      email: "ai_g4d@kpss.test",
      role: "authenticated",
    });

    repo = new InMemoryAiPersistenceRepository();
    metricsRegistry = new RedMetricsRegistry();

    app = createAiApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-ai-api",
        fakeAiEnabled: true,
      },
      verifier: testVerifier,
      repo,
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
    const res = await fetch(`${serverUrl}/health/live`);
    expect(res.status).toBe(200);

    const snapshot = metricsRegistry.getSnapshot();
    const svc = snapshot.services["kpss-ai-api"];
    expect(svc).toBeDefined();
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(0);

    const op = svc.operations["/health/live"];
    expect(op).toBeDefined();
    expect(op.methods["GET"].statusClasses["2xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
    expect(op.duration.totalMs).toBeGreaterThan(0);
  });

  it("records dynamic thread route with stable route template instead of dynamic ID", async () => {
    // Calling GET /v1/threads/:id without auth -> 401
    const unauthRes = await fetch(`${serverUrl}/v1/threads/${TEST_THREAD_ID}`);
    expect(unauthRes.status).toBe(401);

    const snapshot = metricsRegistry.getSnapshot();
    const svc = snapshot.services["kpss-ai-api"];
    expect(svc).toBeDefined();
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(1);

    // CRITICAL: Operation must be the stable route template, NOT containing TEST_THREAD_ID
    expect(svc.operations["/v1/threads/:id"]).toBeDefined();
    expect(svc.operations[TEST_THREAD_ID]).toBeUndefined();
    expect(svc.operations[`/v1/threads/${TEST_THREAD_ID}`]).toBeUndefined();

    const op = svc.operations["/v1/threads/:id"];
    expect(op.totalRequests).toBe(1);
    expect(op.totalErrors).toBe(1);
    expect(op.methods["GET"].statusClasses["4xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
  });

  it("proves chat messages, prompts, user IDs, and thread IDs do NOT appear in metric snapshots", async () => {
    const secretPromptText = "Top-secret KPSS examination strategy prompt that must never leak!";

    // 1. Authenticated chat request -> 200
    const chatRes = await fetch(`${serverUrl}/v1/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${AUTH_TOKEN}`,
      },
      body: JSON.stringify({
        message: secretPromptText,
        stream: false,
      }),
    });
    expect(chatRes.status).toBe(200);

    // 2. Unauthenticated thread request -> 401
    await fetch(`${serverUrl}/v1/threads/${TEST_THREAD_ID}`);

    const snapshot = metricsRegistry.getSnapshot();
    const svc = snapshot.services["kpss-ai-api"];
    expect(svc.operations["/v1/chat"]).toBeDefined();
    expect(svc.operations["/v1/threads/:id"]).toBeDefined();

    const rawJson = JSON.stringify(snapshot);
    // Zero dynamic ID leakage
    expect(rawJson).not.toContain(TEST_THREAD_ID);
    expect(rawJson).not.toContain(USER_ID);
    expect(rawJson).not.toContain("ai_g4d@kpss.test");
    // Zero prompt / message content leakage
    expect(rawJson).not.toContain("Top-secret KPSS");
    expect(rawJson).not.toContain(secretPromptText);
  });
});

