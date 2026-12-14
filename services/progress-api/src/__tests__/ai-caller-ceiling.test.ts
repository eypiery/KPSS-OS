/**
 * @fileoverview W10-H — the `ai-api` caller ceiling on the Progress owner over real HTTP (WAVE10_EXECUTION_BRIEF §4 "W10-H").
 *
 * `ai-api` holds a Progress pair credential SOLELY for `GET /v1/internal/progress/ai-context` (the owner opt-in).
 * The same credential must not unlock any other Progress route — mutating or non-allowlisted read (SEC10 / SEC12):
 *  - service-only routes refuse `ai-api` with the generic 403 `"Invalid service authentication credential."`, identical
 *    to an invalid credential, and read no source;
 *  - mixed user-JWT-or-service routes and user-JWT routes treat `ai-api` identically to an invalid credential (401/400)
 *    and create no study session;
 *  - existing ceilings (`read-api`, `platform-preparation`, `platform-learning`) remain unchanged and cannot call `ai-context`.
 * In-memory repositories plus source stubs keep this DB-free. Synthetic callers, credentials and learners only.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createProgressApp, type ProgressAppInstance } from "../app.js";
import { createInMemoryProgressRepositories } from "../adapters/in-memory-progress-repository.js";
import type { LearningBaselineRequest } from "../domain/learning-legacy-values.js";

const CRED = {
  "ai-api": "synthetic-w10h-ceiling-ai-api-credential",
  "read-api": "synthetic-w10h-ceiling-read-api-credential",
  "platform-preparation": "synthetic-w10h-ceiling-platform-preparation-credential",
  "platform-learning": "synthetic-w10h-ceiling-platform-learning-credential",
  core: "synthetic-w10h-ceiling-core-credential",
} as const;
const LEGACY = "synthetic-w10h-ceiling-legacy-secret";
const USER = "11111111-aaaa-4000-8000-0000000000a1";
const TASK = "55555555-5555-4000-8000-0000000000a1";
const USER_TOKEN = "synthetic-w10h-progress-user-jwt";

const own = (callerId: keyof typeof CRED, extra: Record<string, string> = {}) =>
  createServiceAuthHeaders({ callerId, credential: CRED[callerId] }, extra);
const invalidCredential = (extra: Record<string, string> = {}) =>
  createServiceAuthHeaders({ callerId: "core", credential: "synthetic-w10h-wrong" }, extra);

async function errorBody(res: Response): Promise<{ status: number; code: string; message: string }> {
  const body = (await res.json()) as { error: { code: string; message: string } };
  return { status: res.status, code: body.error.code, message: body.error.message };
}

const sourceReads: string[] = [];
let app: ProgressAppInstance;
let base: string;
const repos = createInMemoryProgressRepositories();

beforeAll(async () => {
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(USER_TOKEN, { sub: USER, email: "w10h-progress@kpss.test", role: "authenticated" });

  app = createProgressApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-progress-w10h-ceiling",
      serviceAuthCallersJson: JSON.stringify(CRED),
      serviceSecret: LEGACY,
    },
    verifier,
    repositories: {
      ...repos,
      studySessionSource: {
        async getStudySessionSnapshot(request) {
          sourceReads.push("study-sessions");
          return { userId: request.userId, streamSequence: 0, items: [], nextCursor: null };
        },
      },
      reviewItemSource: {
        async getReviewItemSnapshot(request) {
          sourceReads.push("review-items");
          return { userId: request.userId, streamSequence: 0, reviewItems: [], nextCursor: null };
        },
      },
      learnerStateEvidence: {
        async listLearnerStateEvidence() {
          sourceReads.push("evidence");
          return [];
        },
      },
      learningBaseline: {
        async getLearningBaselinePage(request: LearningBaselineRequest) {
          sourceReads.push(`baseline:${request.limit}`);
          return { learners: [], nextAfterUserId: null };
        },
      },
    },
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
});

afterAll(async () => {
  await app?.close();
});

interface Route {
  readonly label: string;
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly body?: unknown;
  /** The status an invalid credential gets here (service-only routes 403; mixed/user routes 401/400). */
  readonly invalidStatus: number;
}

const REFUSED_ROUTES: readonly Route[] = [
  // Mutating routes
  {
    label: "POST /v1/study-sessions (mutating user route)",
    method: "POST",
    path: "/v1/study-sessions",
    body: { subjectId: "matematik", topicId: "problemler", questionCount: 10, correct: 8, wrong: 2, blank: 0, durationMin: 20 },
    invalidStatus: 401,
  },
  {
    label: "POST /v1/internal/progress/tasks/batch-total-questions",
    method: "POST",
    path: "/v1/internal/progress/tasks/batch-total-questions",
    body: { userId: USER, taskIds: [TASK] },
    invalidStatus: 401,
  },
  {
    label: "POST /v1/internal/progress/cron/mastery (mutating internal)",
    method: "POST",
    path: "/v1/internal/progress/cron/mastery",
    body: { userId: USER },
    invalidStatus: 401,
  },
  // Non-allowlisted read routes
  { label: "GET /v1/reviews/due (user read)", method: "GET", path: "/v1/reviews/due?today=2026-07-15", invalidStatus: 401 },
  {
    label: "GET /v1/internal/progress/study-daily-activity",
    method: "GET",
    path: `/v1/internal/progress/study-daily-activity?userId=${USER}&through=2026-07-15`,
    invalidStatus: 401,
  },
  {
    label: "GET /v1/internal/progress/day-session-totals",
    method: "GET",
    path: `/v1/internal/progress/day-session-totals?userId=${USER}&date=2026-07-15`,
    invalidStatus: 401,
  },
  {
    label: "GET /v1/internal/progress/cron/sr-debt",
    method: "GET",
    path: `/v1/internal/progress/cron/sr-debt?userId=${USER}&today=2026-07-15`,
    invalidStatus: 401,
  },
  {
    label: "GET /v1/internal/progress/cron/insight-inputs",
    method: "GET",
    path: `/v1/internal/progress/cron/insight-inputs?userId=${USER}&today=2026-07-15`,
    invalidStatus: 401,
  },
  {
    label: "GET /v1/internal/progress/cron/candidates",
    method: "GET",
    path: "/v1/internal/progress/cron/candidates?today=2026-07-15",
    invalidStatus: 400,
  },
  {
    label: "GET /v1/internal/progress/study-sessions/snapshot",
    method: "GET",
    path: `/v1/internal/progress/study-sessions/snapshot?userId=${USER}`,
    invalidStatus: 403,
  },
  {
    label: "GET /v1/internal/progress/review-items/snapshot",
    method: "GET",
    path: `/v1/internal/progress/review-items/snapshot?userId=${USER}`,
    invalidStatus: 403,
  },
  {
    label: "GET /v1/internal/progress/learner-state-evidence",
    method: "GET",
    path: "/v1/internal/progress/learner-state-evidence?limit=5",
    invalidStatus: 403,
  },
  {
    label: "GET /v1/internal/progress/learning-baseline",
    method: "GET",
    path: "/v1/internal/progress/learning-baseline?limit=5",
    invalidStatus: 403,
  },
];

function send(route: Route, headers: Record<string, string>): Promise<Response> {
  return fetch(`${base}${route.path}`, {
    method: route.method,
    headers: route.body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
    body: route.body === undefined ? undefined : JSON.stringify(route.body),
  });
}

describe("W10-H — ai-api is refused on every non-allowlisted Progress route", () => {
  it.each(REFUSED_ROUTES.map((r) => [r.label, r] as const))(
    "%s treats ai-api identically to an invalid credential and touches no source",
    async (_label, route) => {
      const beforeReads = sourceReads.length;
      const beforeSessions = (await repos.studySessions.listStudySessions(USER)).length;
      const ai = await errorBody(await send(route, own("ai-api")));
      const invalid = await errorBody(await send(route, invalidCredential()));
      expect(ai.status).toBe(route.invalidStatus);
      expect(ai).toEqual(invalid);
      expect(sourceReads.length).toBe(beforeReads);
      expect((await repos.studySessions.listStudySessions(USER)).length).toBe(beforeSessions);
    },
  );

  it("service-only routes answer ai-api with the generic 403 credential message", async () => {
    for (const route of REFUSED_ROUTES.filter((r) => r.invalidStatus === 403)) {
      expect(await errorBody(await send(route, own("ai-api"))), route.label).toEqual({
        status: 403,
        code: "FORBIDDEN",
        message: "Invalid service authentication credential.",
      });
    }
  });
});

describe("W10-H — ai-api is served on its ai-context opt-in and existing ceilings stay unchanged", () => {
  it("GET /v1/internal/progress/ai-context serves ai-api, core, and end-user JWT", async () => {
    const path = `${base}/v1/internal/progress/ai-context?userId=${USER}&today=2026-07-15`;
    const aiRes = await fetch(path, { headers: own("ai-api") });
    expect(aiRes.status).toBe(200);
    expect(await aiRes.json()).toMatchObject({ todayQuestions: 0, todayStudyMinutes: 0, dueReviewsCount: 0 });

    const coreRes = await fetch(path, { headers: own("core") });
    expect(coreRes.status).toBe(200);

    const userRes = await fetch(`${base}/v1/internal/progress/ai-context?today=2026-07-15`, {
      headers: { Authorization: `Bearer ${USER_TOKEN}` },
    });
    expect(userRes.status).toBe(200);
  });

  it("other ceiling callers are still refused on ai-context and served on their own routes", async () => {
    const aiCtxPath = `${base}/v1/internal/progress/ai-context?userId=${USER}&today=2026-07-15`;
    const invalid = await errorBody(await fetch(aiCtxPath, { headers: invalidCredential() }));
    for (const caller of ["read-api", "platform-preparation", "platform-learning"] as const) {
      expect(await errorBody(await fetch(aiCtxPath, { headers: own(caller) })), caller).toEqual(invalid);
    }

    const before = sourceReads.length;
    expect((await fetch(`${base}/v1/internal/progress/study-sessions/snapshot?userId=${USER}`, { headers: own("read-api") })).status).toBe(200);
    expect((await fetch(`${base}/v1/internal/progress/review-items/snapshot?userId=${USER}`, { headers: own("read-api") })).status).toBe(200);
    expect((await fetch(`${base}/v1/internal/progress/learner-state-evidence?limit=5`, { headers: own("platform-preparation") })).status).toBe(200);
    expect((await fetch(`${base}/v1/internal/progress/learning-baseline?limit=5`, { headers: own("platform-learning") })).status).toBe(200);
    expect(sourceReads.slice(before)).toEqual(["study-sessions", "review-items", "evidence", "baseline:5"]);
    expect((await send(REFUSED_ROUTES[1]!, own("core"))).status).toBe(200);
  });
});
