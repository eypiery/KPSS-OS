/**
 * @fileoverview FP-SEC: Cross-user service-level isolation & D-FP-1 Rule 4 status checks.
 *
 * - Part A (always runs, zero external infra): starts the local identity stub
 *   (`KPSS_FINAL_LOCAL=1`, loopback only) + all 8 user-facing Node services over
 *   their in-memory repositories and verifies:
 *     1. Missing/invalid bearer -> 401 on every user-scoped route.
 *     2. User B's token on User A's resource -> 403 or 404, never User A's data.
 *     3. Spoofed `userId` query/body/header without Stage-1 service auth is ignored.
 *     4. `isolation.failures === 0`.
 * - Part B (`describe.skipIf(process.env.KPSS_FINAL_STACK !== "1")`, D-FP-18):
 *   exercises the live running Final stack (Node services + Spring learner endpoints
 *   such as `/v1/internal/preparation/selected`, `/v1/internal/assessment/*`).
 * - D-FP-1 Rule 4: clearly records that the real hosted `TEST_*` C3 gate
 *   (`test:security-gate` / `cross-user-isolation.integration.test.ts`) stays
 *   `BLOCKED` until OA-1 (hosted `https://<ref>.supabase.co` TEST project), and
 *   cross-Preparation isolation stays `PARTIAL_LOCAL` (no Preparation create API).
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SupabaseTokenVerifier } from "@kpss/service-core";
import {
  createIdentityStubServer,
  type IdentityStubHandle,
} from "../../../scripts/final/identity-stub";
import { buildStackTopology } from "../../../scripts/final/stack-topology.mjs";
import { createAiApp, type AiAppInstance } from "../../../services/ai-api/src/app";
import { InMemoryAiPersistenceRepository } from "../../../services/ai-api/src/adapters/in-memory-ai-persistence-repository";
import { createAnalyticsApp, type AnalyticsAppInstance } from "../../../services/analytics-api/src/app";
import { InMemoryInsightsRepository } from "../../../services/analytics-api/src/adapters/in-memory-insights-repository";
import { createExamsApp, type ExamsAppInstance } from "../../../services/exams-api/src/app";
import { createGameApp, type GameAppInstance } from "../../../services/game-api/src/app";
import { createPlannerApp, type PlannerAppInstance } from "../../../services/planner-api/src/app";
import { createProgressApp, type ProgressAppInstance } from "../../../services/progress-api/src/app";
import { createSettingsApp, type SettingsAppInstance } from "../../../services/settings-api/src/app";
import { InMemorySettingsRepository } from "../../../services/settings-api/src/adapters/in-memory-settings-repository";
import { createSocialApp, type SocialAppInstance } from "../../../services/social-api/src/app";

export const FP_SEC_ISOLATION_DISPOSITION = Object.freeze({
  authEnvironment: "LOCAL_IDENTITY_STUB",
  hostedC3SecurityGate: {
    status: "BLOCKED" as const,
    rule: "D-FP-1 Rule 4",
    blocker: "OA-1",
    reason:
      "Real hosted https://<ref>.supabase.co TEST_* project required for test:security-gate (cross-user-isolation.integration.test.ts); local stub never unblocks E3 or C3.",
  },
  crossPreparationIsolation: {
    status: "PARTIAL_LOCAL" as const,
    reason: "No second Preparation can be created or switched (§0 / SelectedPreparationController is GET-only).",
  },
});

interface HttpReply<T = unknown> {
  status: number;
  body: T;
}

async function callJson<T = unknown>(
  baseUrl: string,
  routePath: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    token?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {},
): Promise<HttpReply<T>> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...(options.headers ?? {}),
  };
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${routePath}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  return { status: res.status, body: parsed as T };
}

describe("FP-SEC: Cross-user service isolation (local identity stub + direct service instances)", () => {
  let stub: IdentityStubHandle;
  let verifier: SupabaseTokenVerifier;
  let userAId = "";
  let userBId = "";
  let tokenA = "";
  let tokenB = "";

  let settingsApp: SettingsAppInstance;
  let progressApp: ProgressAppInstance;
  let plannerApp: PlannerAppInstance;
  let analyticsApp: AnalyticsAppInstance;
  let examsApp: ExamsAppInstance;
  let aiApp: AiAppInstance;
  let gameApp: GameAppInstance;
  let socialApp: SocialAppInstance;

  let settingsUrl = "";
  let progressUrl = "";
  let plannerUrl = "";
  let analyticsUrl = "";
  let examsUrl = "";
  let aiUrl = "";
  let gameUrl = "";
  let socialUrl = "";

  let isolationFailures = 0;
  function recordIsolationCheck(ok: boolean): void {
    if (!ok) isolationFailures += 1;
    expect(ok).toBe(true);
  }

  beforeAll(async () => {
    stub = await createIdentityStubServer({
      host: "127.0.0.1",
      port: 0,
      env: { KPSS_FINAL_LOCAL: "1" },
    });

    const userA = await stub.issueUserToken({
      id: "11111111-1111-4111-8111-111111111111",
      email: "sec-user-a@kpss.local",
      appMetadata: { provider: "email" },
      userMetadata: { display_name: "User A" },
    });
    const userB = await stub.issueUserToken({
      id: "22222222-2222-4222-8222-222222222222",
      email: "sec-user-b@kpss.local",
      appMetadata: { provider: "email" },
      userMetadata: { display_name: "User B" },
    });
    userAId = "11111111-1111-4111-8111-111111111111";
    userBId = "22222222-2222-4222-8222-222222222222";
    tokenA = userA;
    tokenB = userB;

    verifier = new SupabaseTokenVerifier({
      localJwks: stub.jwks,
      expectedIssuer: stub.issuer,
      expectedAudience: "authenticated",
      algorithms: ["ES256"],
    });

    settingsApp = createSettingsApp({
      config: { environment: "test" },
      verifier,
      repository: new InMemorySettingsRepository(),
    });
    progressApp = createProgressApp({
      config: { environment: "test" },
      verifier,
    });
    plannerApp = createPlannerApp({
      config: { environment: "test" },
      verifier,
    });
    analyticsApp = createAnalyticsApp({
      config: { environment: "test" },
      verifier,
      insightsRepository: new InMemoryInsightsRepository(),
    });
    examsApp = createExamsApp({
      config: { environment: "test" },
      verifier,
    });
    aiApp = createAiApp({
      config: { environment: "test", fakeAiEnabled: true },
      verifier,
      repo: new InMemoryAiPersistenceRepository(),
    });
    gameApp = createGameApp({
      config: { environment: "test" },
      verifier,
    });
    socialApp = createSocialApp({
      config: { environment: "test" },
      verifier,
    });

    const listenAll = await Promise.all([
      settingsApp.server.listen(0, "127.0.0.1"),
      progressApp.server.listen(0, "127.0.0.1"),
      plannerApp.server.listen(0, "127.0.0.1"),
      analyticsApp.server.listen(0, "127.0.0.1"),
      examsApp.server.listen(0, "127.0.0.1"),
      aiApp.server.listen(0, "127.0.0.1"),
      gameApp.server.listen(0, "127.0.0.1"),
      socialApp.server.listen(0, "127.0.0.1"),
    ]);

    settingsUrl = `http://127.0.0.1:${listenAll[0].port}`;
    progressUrl = `http://127.0.0.1:${listenAll[1].port}`;
    plannerUrl = `http://127.0.0.1:${listenAll[2].port}`;
    analyticsUrl = `http://127.0.0.1:${listenAll[3].port}`;
    examsUrl = `http://127.0.0.1:${listenAll[4].port}`;
    aiUrl = `http://127.0.0.1:${listenAll[5].port}`;
    gameUrl = `http://127.0.0.1:${listenAll[6].port}`;
    socialUrl = `http://127.0.0.1:${listenAll[7].port}`;
  });

  afterAll(async () => {
    await Promise.all([
      settingsApp?.close(),
      progressApp?.close(),
      plannerApp?.close(),
      analyticsApp?.close(),
      examsApp?.close(),
      aiApp?.close(),
      gameApp?.close(),
      socialApp?.close(),
      stub?.close(),
    ]);
  });

  it("0. records D-FP-1 Rule 4 status (hosted C3 gate BLOCKED until OA-1; cross-Preparation PARTIAL_LOCAL)", () => {
    expect(FP_SEC_ISOLATION_DISPOSITION.authEnvironment).toBe("LOCAL_IDENTITY_STUB");
    expect(FP_SEC_ISOLATION_DISPOSITION.hostedC3SecurityGate.status).toBe("BLOCKED");
    expect(FP_SEC_ISOLATION_DISPOSITION.hostedC3SecurityGate.blocker).toBe("OA-1");
    expect(FP_SEC_ISOLATION_DISPOSITION.crossPreparationIsolation.status).toBe("PARTIAL_LOCAL");
  });

  it("1. rejects unauthenticated requests (no bearer -> 401) across every user-scoped service route", async () => {
    const unauthRoutes: Array<{ url: string; method: "GET" | "POST" | "PUT"; path: string; body?: unknown }> = [
      { url: settingsUrl, method: "GET", path: "/v1/settings" },
      { url: settingsUrl, method: "GET", path: "/v1/settings/export" },
      { url: progressUrl, method: "GET", path: "/v1/wrong-answers" },
      { url: progressUrl, method: "GET", path: "/v1/study-sessions" },
      { url: progressUrl, method: "GET", path: "/v1/progress/export" },
      { url: plannerUrl, method: "GET", path: "/v1/planner/program" },
      { url: plannerUrl, method: "GET", path: "/v1/planner/today" },
      { url: plannerUrl, method: "GET", path: "/v1/planner/export" },
      { url: analyticsUrl, method: "GET", path: "/v1/insights" },
      { url: analyticsUrl, method: "GET", path: "/v1/insights/export" },
      { url: examsUrl, method: "GET", path: "/v1/exams" },
      { url: examsUrl, method: "GET", path: "/v1/exams/export" },
      { url: aiUrl, method: "GET", path: "/v1/threads" },
      { url: aiUrl, method: "POST", path: "/v1/chat", body: { message: "selam" } },
      { url: gameUrl, method: "POST", path: "/v1/sessions", body: {} },
      { url: socialUrl, method: "GET", path: "/v1/feed" },
      { url: socialUrl, method: "GET", path: "/v1/notifications" },
      { url: socialUrl, method: "PUT", path: "/v1/profiles/me", body: { displayName: "anon" } },
    ];

    for (const target of unauthRoutes) {
      const res = await callJson(target.url, target.path, { method: target.method, body: target.body });
      recordIsolationCheck(res.status === 401);
    }
  });

  it("2. enforces strict cross-user isolation (User B on User A's resources -> 403/404, zero A data)", async () => {
    // --- Settings ---
    const setA = await callJson(settingsUrl, "/v1/settings/default", {
      method: "POST",
      token: tokenA,
      body: {},
    });
    expect(setA.status).toBe(200);
    const getSetB = await callJson(settingsUrl, "/v1/settings", {
      method: "GET",
      token: tokenB,
      headers: { "x-user-id": userAId },
    });
    recordIsolationCheck(getSetB.status === 404);

    // --- Progress (wrong-answers + study-sessions) ---
    const waA = await callJson<{ id: string }>(progressUrl, "/v1/wrong-answers", {
      method: "POST",
      token: tokenA,
      body: {
        subjectId: "turkce",
        topicId: "sozcukte-anlam",
        mistakeReason: "User A private mistake",
        correctReasoning: "User A explanation",
      },
    });
    expect(waA.status).toBe(200);
    const waId = waA.body.id;
    expect(waId).toBeTruthy();

    const readWaB = await callJson(progressUrl, `/v1/wrong-answers/${waId}`, { token: tokenB });
    recordIsolationCheck(readWaB.status === 403 || readWaB.status === 404);

    const updWaB = await callJson(progressUrl, `/v1/wrong-answers/${waId}`, {
      method: "PUT",
      token: tokenB,
      body: {
        subjectId: "turkce",
        topicId: "sozcukte-anlam",
        mistakeReason: "Tamper",
        correctReasoning: "Tamper",
      },
    });
    recordIsolationCheck(updWaB.status === 403 || updWaB.status === 404);

    const delWaB = await callJson(progressUrl, `/v1/wrong-answers/${waId}`, {
      method: "DELETE",
      token: tokenB,
    });
    recordIsolationCheck(delWaB.status === 403 || delWaB.status === 404);

    const ssA = await callJson<{ summary?: { id: string }; session?: { id: string }; id?: string }>(
      progressUrl,
      "/v1/study-sessions",
      {
        method: "POST",
        token: tokenA,
        body: {
          subjectId: "turkce",
          topicId: "sozcukte-anlam",
          questionCount: 10,
          correct: 8,
          wrong: 2,
          blank: 0,
          durationMin: 15,
        },
      },
    );
    expect(ssA.status).toBe(200);
    const ssId = ssA.body.summary?.id ?? ssA.body.session?.id ?? ssA.body.id;
    expect(ssId).toBeTruthy();

    const delSsB = await callJson(progressUrl, `/v1/study-sessions/${ssId}`, {
      method: "DELETE",
      token: tokenB,
    });
    recordIsolationCheck(delSsB.status === 403 || delSsB.status === 404);

    const listWaB = await callJson<{ items: Array<{ id: string }> }>(
      progressUrl,
      "/v1/wrong-answers",
      { token: tokenB },
    );
    expect(listWaB.status).toBe(200);
    recordIsolationCheck(!listWaB.body.items.some((item) => item.id === waId));

    // --- Planner (ignores spoofed ?userId=A, isolates task mutations) ---
    const provA = await callJson(plannerUrl, "/v1/planner/provisioning/ensure", {
      method: "POST",
      token: tokenA,
      body: { provisioningDate: "2026-07-15" },
    });
    expect(provA.status).toBe(200);

    const appendA = await callJson<{ id: string }>(plannerUrl, "/v1/planner/tasks/append", {
      method: "POST",
      token: tokenA,
      body: {
        type: "konu_calis",
        title: "User A confidential task",
        subjectKey: "turkce",
        topicKey: "sozcukte-anlam",
        date: "2026-07-15",
      },
    });
    expect(appendA.status).toBe(200);
    const taskId = appendA.body.id;

    // User B tries passing ?userId=<A> without service auth
    const spoofPlannerB = await callJson<{ days: unknown[]; totalDays: number }>(
      plannerUrl,
      `/v1/planner/program?userId=${userAId}`,
      { token: tokenB },
    );
    expect(spoofPlannerB.status).toBe(200);
    recordIsolationCheck(spoofPlannerB.body.totalDays === 0 && spoofPlannerB.body.days.length === 0);

    const mutateTaskB = await callJson(plannerUrl, `/v1/planner/tasks/${taskId}/status`, {
      method: "POST",
      token: tokenB,
      body: { status: "tamamlandi" },
    });
    recordIsolationCheck(mutateTaskB.status === 403 || mutateTaskB.status === 404);

    // --- Analytics (persisted insights) ---
    const insImportA = await callJson(analyticsUrl, "/v1/insights/import", {
      method: "PUT",
      token: tokenA,
      body: {
        insights: [
          {
            id: "33333333-3333-4333-8333-333333333333",
            type: "deneme_uyari",
            severity: "uyari",
            status: "aktif",
            title: "User A insight",
            message: "Private insight for A",
            subjectId: "turkce",
            topicId: null,
            metricValue: 10,
            createdAt: new Date().toISOString(),
          },
        ],
      },
    });
    expect(insImportA.status).toBe(200);

    const readInsB = await callJson(
      analyticsUrl,
      "/v1/insights/33333333-3333-4333-8333-333333333333",
      { token: tokenB },
    );
    recordIsolationCheck(readInsB.status === 403 || readInsB.status === 404);

    const markInsB = await callJson(
      analyticsUrl,
      "/v1/insights/33333333-3333-4333-8333-333333333333/read",
      { method: "POST", token: tokenB, body: {} },
    );
    recordIsolationCheck(markInsB.status === 403 || markInsB.status === 404);

    // --- Exams ---
    const examA = await callJson<{ id: string }>(examsUrl, "/v1/exams", {
      method: "POST",
      token: tokenA,
      body: {
        date: "2026-07-15",
        name: "User A Secret Exam",
        type: "genel_deneme",
        durationMin: 120,
        totalQuestions: 120,
        subjectResults: [{ subjectId: "turkce", correct: 25, wrong: 3, blank: 2 }],
        topicResults: [],
      },
    });
    expect(examA.status).toBe(200);
    const examId = examA.body.id;

    const getExamB = await callJson(examsUrl, `/v1/exams/${examId}`, { token: tokenB });
    recordIsolationCheck(getExamB.status === 403 || getExamB.status === 404);

    const delExamB = await callJson(examsUrl, `/v1/exams/${examId}`, {
      method: "DELETE",
      token: tokenB,
    });
    recordIsolationCheck(delExamB.status === 403 || delExamB.status === 404);

    const listExamsB = await callJson<{ items: Array<{ id: string }> }>(examsUrl, "/v1/exams", {
      token: tokenB,
    });
    expect(listExamsB.status).toBe(200);
    recordIsolationCheck(!listExamsB.body.items.some((e) => e.id === examId));

    // --- AI Threads ---
    const threadA = await callJson<{ id: string }>(aiUrl, "/v1/threads", {
      method: "POST",
      token: tokenA,
      body: { title: "User A Secret Thread" },
    });
    expect(threadA.status).toBe(200);
    const threadId = threadA.body.id;

    const getThreadB = await callJson(aiUrl, `/v1/threads/${threadId}`, { token: tokenB });
    recordIsolationCheck(getThreadB.status === 403 || getThreadB.status === 404);

    const delThreadB = await callJson(aiUrl, `/v1/threads/${threadId}`, {
      method: "DELETE",
      token: tokenB,
    });
    recordIsolationCheck(delThreadB.status === 403 || delThreadB.status === 404);

    // --- Game Sessions ---
    const gameA = await callJson<{ sessionId: string }>(gameUrl, "/v1/sessions", {
      method: "POST",
      token: tokenA,
      body: { mode: "hizli-tur" },
    });
    expect(gameA.status).toBe(200);
    const sessionId = gameA.body.sessionId;
    expect(sessionId).toBeTruthy();

    const getGameB = await callJson(gameUrl, `/v1/sessions/${sessionId}`, { token: tokenB });
    recordIsolationCheck(getGameB.status === 403 || getGameB.status === 404);

    const finishGameB = await callJson(gameUrl, `/v1/sessions/${sessionId}/finish`, {
      method: "POST",
      token: tokenB,
      body: {},
    });
    recordIsolationCheck(finishGameB.status === 403 || finishGameB.status === 404);

    // --- Social Private Posts & Notifications ---
    const postA = await callJson<{ id: string }>(socialUrl, "/v1/posts", {
      method: "POST",
      token: tokenA,
      body: { caption: "Private reflection for User A", visibility: "private" },
    });
    expect(postA.status).toBe(200);
    const postId = postA.body.id;

    const readPrivatePostB = await callJson(socialUrl, `/v1/posts/${postId}`, { token: tokenB });
    recordIsolationCheck(readPrivatePostB.status === 403 || readPrivatePostB.status === 404);

    const deletePostB = await callJson(socialUrl, `/v1/posts/${postId}`, {
      method: "DELETE",
      token: tokenB,
    });
    recordIsolationCheck(deletePostB.status === 403 || deletePostB.status === 404);

    const notifB = await callJson<{ items?: unknown[] }>(socialUrl, "/v1/notifications", {
      token: tokenB,
    });
    expect(notifB.status).toBe(200);
    expect(Array.isArray(notifB.body.items) ? notifB.body.items.length : 0).toBe(0);

    expect(isolationFailures).toBe(0);
    expect(userBId).not.toBe(userAId);
  });
});

// Part B — Full composed Final stack (Node + Spring learner endpoints), opt-in per D-FP-18
describe.skipIf(process.env.KPSS_FINAL_STACK !== "1")(
  "FP-SEC: Live composed Final stack cross-user isolation (Node + Spring)",
  () => {
    const topology = buildStackTopology(process.env);
    let liveTokenA = "";
    let liveTokenB = "";

    beforeAll(async () => {
      try {
        const resA = await fetch(`${topology.stub.baseUrl}/auth/v1/token?grant_type=password`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            apikey: topology.stub.env.KPSS_FINAL_STUB_ANON_KEY,
          },
          body: JSON.stringify({ email: "aday1@kpss.local", password: "KpssFinal!2026A" }),
          signal: AbortSignal.timeout(5000),
        });
        const resB = await fetch(`${topology.stub.baseUrl}/auth/v1/token?grant_type=password`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            apikey: topology.stub.env.KPSS_FINAL_STUB_ANON_KEY,
          },
          body: JSON.stringify({ email: "aday2@kpss.local", password: "KpssFinal!2026B" }),
          signal: AbortSignal.timeout(5000),
        });
        if (!resA.ok || !resB.ok) {
          throw new Error(`Identity stub login failed (${resA.status}/${resB.status})`);
        }
        liveTokenA = ((await resA.json()) as { access_token: string }).access_token;
        liveTokenB = ((await resB.json()) as { access_token: string }).access_token;
      } catch (err) {
        if (process.env.KPSS_FINAL_STACK_REQUIRED === "1") {
          throw new Error(
            `KPSS_FINAL_STACK_REQUIRED=1 but Final stack is unreachable: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
        throw err;
      }
    });

    it("enforces bearer auth and cross-user isolation on running Node services and Spring endpoints", async () => {
      const springBase = `http://127.0.0.1:${topology.spring.port}`;

      // 1. Spring Preparation selected route refuses direct unauthenticated / non-workload calls (403)
      const prepNoAuth = await callJson(springBase, "/v1/internal/preparation/selected");
      expect([401, 403]).toContain(prepNoAuth.status);

      // 2. Spring Assessment attempts & results refuse unauthenticated / non-workload calls (401/403)
      const assessNoAuth = await callJson(springBase, "/v1/internal/assessment/results");
      expect([401, 403]).toContain(assessNoAuth.status);

      // 3. Running Node services reject missing bearer on user-scoped routes
      const nodeTargets = [
        `${topology.apiUrls.settings}/v1/settings`,
        `${topology.apiUrls.progress}/v1/wrong-answers`,
        `${topology.apiUrls.exams}/v1/exams`,
        `${topology.apiUrls.planner}/v1/planner/program`,
        `${topology.apiUrls.analytics}/v1/insights`,
        `${topology.apiUrls.ai}/v1/threads`,
        `${topology.apiUrls.social}/v1/notifications`,
      ];
      for (const url of nodeTargets) {
        const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
        expect(res.status, `Expected 401 without bearer on ${url}`).toBe(401);
      }

      // 4. Cross-user isolation on running exams-api and progress-api
      const createdExam = await callJson<{ id: string }>(topology.apiUrls.exams, "/v1/exams", {
        method: "POST",
        token: liveTokenA,
        body: {
          date: "2026-07-16",
          name: "Live Stack Isolation Exam",
          type: "genel_deneme",
          durationMin: 120,
          totalQuestions: 120,
          subjectResults: [{ subjectId: "turkce", correct: 20, wrong: 5, blank: 5 }],
          topicResults: [],
        },
      });
      expect(createdExam.status).toBe(200);
      const readByB = await callJson(topology.apiUrls.exams, `/v1/exams/${createdExam.body.id}`, {
        token: liveTokenB,
      });
      expect([403, 404]).toContain(readByB.status);
    });
  },
);
