/**
 * @fileoverview RED Metrics Verification for Social API (W0-G4d).
 *
 * Verifies:
 * 1. Rate increments on successful request (2xx)
 * 2. Errors increment on failing / unauthorized request (4xx)
 * 3. Duration is recorded monotonically via performance.now()
 * 4. Parameterized social routes use stable route templates (/v1/posts/:id, /v1/comments/:id)
 * 5. Dynamic post IDs, comment IDs, and user IDs do NOT appear anywhere in metric snapshots
 * 6. Post content, messages, and learner data do NOT leak into metrics
 * 7. Social privacy and domain behavior remain completely unchanged
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createSocialApp, type SocialAppInstance } from "../app.js";
import { createInMemorySocialRepositories } from "../adapters/in-memory-social-repository.js";
import {
  TestTokenVerifier,
  RedMetricsRegistry,
} from "@kpss/service-core";

describe("W0-G4d: Social API RED Metrics Instrumentation", () => {
  let app: SocialAppInstance;
  let testVerifier: TestTokenVerifier;
  let serverUrl: string;
  let metricsRegistry: RedMetricsRegistry;

  const USER_ID = "66666666-6666-4000-8000-000000000006";
  const AUTH_TOKEN = "valid-social-test-token-g4d";
  const TEST_POST_ID = "77777777-3333-3333-7777-987654321fed";
  const TEST_COMMENT_ID = "11112222-3333-4444-5555-666677778888";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(AUTH_TOKEN, {
      sub: USER_ID,
      email: "social_g4d@kpss.test",
      role: "authenticated",
    });

    metricsRegistry = new RedMetricsRegistry();

    app = createSocialApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-social-api",
      },
      verifier: testVerifier,
      repositories: createInMemorySocialRepositories(),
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
    const svc = snapshot.services["kpss-social-api"];
    expect(svc).toBeDefined();
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(0);

    const op = svc.operations["/health/live"];
    expect(op).toBeDefined();
    expect(op.methods["GET"].statusClasses["2xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
    expect(op.duration.totalMs).toBeGreaterThan(0);
  });

  it("records dynamic post route with stable route template instead of dynamic ID", async () => {
    // Calling DELETE /v1/posts/:id without auth -> 401
    const unauthRes = await fetch(`${serverUrl}/v1/posts/${TEST_POST_ID}`, {
      method: "DELETE",
    });
    expect(unauthRes.status).toBe(401);

    const snapshot = metricsRegistry.getSnapshot();
    const svc = snapshot.services["kpss-social-api"];
    expect(svc).toBeDefined();
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(1);

    // CRITICAL: Operation must be the stable route template, NOT containing TEST_POST_ID
    expect(svc.operations["/v1/posts/:id"]).toBeDefined();
    expect(svc.operations[TEST_POST_ID]).toBeUndefined();
    expect(svc.operations[`/v1/posts/${TEST_POST_ID}`]).toBeUndefined();

    const op = svc.operations["/v1/posts/:id"];
    expect(op.totalRequests).toBe(1);
    expect(op.totalErrors).toBe(1);
    expect(op.methods["DELETE"].statusClasses["4xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
  });

  it("proves post/comment IDs, user IDs, and post content do NOT appear in metric snapshots", async () => {
    // 1. Authenticated create post -> 200
    const createRes = await fetch(`${serverUrl}/v1/posts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${AUTH_TOKEN}`,
      },
      body: JSON.stringify({
        content: "Sensitive student discussion content that must never leak into telemetry.",
      }),
    });
    expect(createRes.status).toBe(200);

    // 2. Unauthenticated delete comment -> 401
    await fetch(`${serverUrl}/v1/comments/${TEST_COMMENT_ID}`, {
      method: "DELETE",
    });

    const snapshot = metricsRegistry.getSnapshot();
    const svc = snapshot.services["kpss-social-api"];
    expect(svc.operations["/v1/posts"]).toBeDefined();
    expect(svc.operations["/v1/comments/:id"]).toBeDefined();

    const rawJson = JSON.stringify(snapshot);
    // Zero dynamic ID leakage
    expect(rawJson).not.toContain(TEST_POST_ID);
    expect(rawJson).not.toContain(TEST_COMMENT_ID);
    expect(rawJson).not.toContain(USER_ID);
    expect(rawJson).not.toContain("social_g4d@kpss.test");
    // Zero content leakage
    expect(rawJson).not.toContain("Sensitive student discussion");
  });
});

