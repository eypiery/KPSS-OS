/**
 * @fileoverview PLANNER-CUTOVER-A — internal (service-authenticated) Progress reads.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import { createProgressApp, type ProgressAppInstance } from "../app.js";
import { createInMemoryProgressRepositories } from "../adapters/in-memory-progress-repository.js";

const SERVICE_SECRET = "progress-internal-secret-cutover-test";
const USER_A = "11111111-aaaa-4000-8000-000000000001";
const USER_B = "22222222-bbbb-4000-8000-000000000002";
const TOKEN_A = "test-jwt-progress-internal-a";
const SUBJECT = "33333333-3333-4000-8000-000000000001";
const TOPIC = "44444444-4444-4000-8000-000000000001";
const TASK_A = "55555555-5555-4000-8000-000000000001";

describe("PLANNER-CUTOVER-A: Progress internal reads", () => {
  let app: ProgressAppInstance;
  let baseUrl: string;

  beforeAll(async () => {
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(TOKEN_A, { sub: USER_A, email: "a@kpss.test", role: "authenticated" });

    app = createProgressApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-progress-internal-test",
        serviceSecret: SERVICE_SECRET,
      },
      verifier,
      repositories: createInMemoryProgressRepositories(),
    });
    const { port } = await app.server.listen(0);
    baseUrl = `http://127.0.0.1:${port}`;

    // seed a study session for USER_A tied to TASK_A on 2026-07-15
    await fetch(`${baseUrl}/v1/study-sessions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN_A}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        subjectId: SUBJECT,
        topicId: TOPIC,
        taskId: TASK_A,
        questionCount: 20,
        correct: 15,
        wrong: 3,
        blank: 2,
        date: "2026-07-15",
      }),
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it("batch-total-questions: rejected without the secret & without a JWT, works with it", async () => {
    const noAuth = await fetch(`${baseUrl}/v1/internal/progress/tasks/batch-total-questions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: USER_A, taskIds: [TASK_A] }),
    });
    expect(noAuth.status).toBe(401);

    const ok = await fetch(`${baseUrl}/v1/internal/progress/tasks/batch-total-questions`, {
      method: "POST",
      headers: { "x-service-auth": SERVICE_SECRET, "Content-Type": "application/json" },
      body: JSON.stringify({ userId: USER_A, taskIds: [TASK_A] }),
    });
    expect(ok.status).toBe(200);
    expect((await ok.json()).counts[TASK_A]).toBe(20);

    const otherUser = await fetch(`${baseUrl}/v1/internal/progress/tasks/batch-total-questions`, {
      method: "POST",
      headers: { "x-service-auth": SERVICE_SECRET, "Content-Type": "application/json" },
      body: JSON.stringify({ userId: USER_B, taskIds: [TASK_A] }),
    });
    expect((await otherUser.json()).counts[TASK_A] ?? 0).toBe(0);
  });

  it("study-daily-activity: per-day question totals through a date", async () => {
    const res = await fetch(
      `${baseUrl}/v1/internal/progress/study-daily-activity?userId=${USER_A}&through=2026-07-20`,
      { headers: { "x-service-auth": SERVICE_SECRET } },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activity).toEqual([{ date: "2026-07-15", totalQuestions: 20 }]);

    const forbidden = await fetch(
      `${baseUrl}/v1/internal/progress/study-daily-activity?userId=${USER_A}&through=2026-07-20`,
    );
    expect(forbidden.status).toBe(401);
  });
});
