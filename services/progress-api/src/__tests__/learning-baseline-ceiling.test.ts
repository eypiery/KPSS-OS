/**
 * W7-B — the `platform-learning` caller ceiling, proven on the Progress owner over real HTTP (WAVE7_EXECUTION_BRIEF T6).
 *
 * `platform-learning` is registered in `PROGRESS_SERVICE_AUTH_CALLERS_JSON` ONLY for `progress.get-learning-baseline`.
 * The same credential must not unlock any other internal Progress path (SEC10 / SEC12): every other route treats it
 * EXACTLY like an invalid credential (403 on the service-only routes; the mixed user-JWT-or-service routes fall through
 * to end-user authentication with the invalid-credential status), and no source behind them is read. The existing
 * ceilings are unchanged: `read-api` is still served on both snapshot routes and `platform-preparation` on the
 * learner-state evidence route, and neither is served on the learning-baseline route. In-memory repositories plus
 * source stubs keep this DB-free. Synthetic callers, credentials and learners only.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createProgressApp, type ProgressAppInstance } from "../app.js";
import { createInMemoryProgressRepositories } from "../adapters/in-memory-progress-repository.js";
import type { LearningBaselineRequest } from "../domain/learning-legacy-values.js";

const CRED = {
  "platform-learning": "synthetic-w7b-ceiling-platform-learning-credential",
  "read-api": "synthetic-w7b-ceiling-read-api-credential",
  "platform-preparation": "synthetic-w7b-ceiling-platform-preparation-credential",
  core: "synthetic-w7b-ceiling-core-credential",
} as const;
const LEGACY = "synthetic-w7b-ceiling-legacy-secret";
const USER = "11111111-aaaa-4000-8000-0000000000b7";
const TASK = "55555555-5555-4000-8000-0000000000b7";

const own = (callerId: keyof typeof CRED, extra: Record<string, string> = {}) => createServiceAuthHeaders({ callerId, credential: CRED[callerId] }, extra);
const invalidCredential = (extra: Record<string, string> = {}) => createServiceAuthHeaders({ callerId: "core", credential: "synthetic-w7b-wrong" }, extra);

async function errorBody(res: Response): Promise<{ status: number; code: string; message: string }> {
  const body = (await res.json()) as { error: { code: string; message: string } };
  return { status: res.status, code: body.error.code, message: body.error.message };
}

const sourceReads: string[] = [];
let app: ProgressAppInstance;
let base: string;

beforeAll(async () => {
  app = createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-w7b-ceiling", serviceAuthCallersJson: JSON.stringify(CRED), serviceSecret: LEGACY },
    verifier: new TestTokenVerifier(),
    repositories: {
      ...createInMemoryProgressRepositories(),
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
  /** The status an invalid credential gets here (service-only routes 403; mixed routes fall through to user auth). */
  readonly invalidStatus: number;
}

const OTHER_INTERNAL_ROUTES: readonly Route[] = [
  { label: "tasks/batch-total-questions", method: "POST", path: "/v1/internal/progress/tasks/batch-total-questions", body: { userId: USER, taskIds: [TASK] }, invalidStatus: 401 },
  { label: "study-daily-activity", method: "GET", path: `/v1/internal/progress/study-daily-activity?userId=${USER}&through=2026-07-15`, invalidStatus: 401 },
  { label: "day-session-totals", method: "GET", path: `/v1/internal/progress/day-session-totals?userId=${USER}&date=2026-07-15`, invalidStatus: 401 },
  { label: "ai-context", method: "GET", path: `/v1/internal/progress/ai-context?userId=${USER}&today=2026-07-15`, invalidStatus: 401 },
  { label: "cron/mastery", method: "POST", path: "/v1/internal/progress/cron/mastery", body: { userId: USER }, invalidStatus: 401 },
  { label: "cron/sr-debt", method: "GET", path: `/v1/internal/progress/cron/sr-debt?userId=${USER}&today=2026-07-15`, invalidStatus: 401 },
  { label: "cron/insight-inputs", method: "GET", path: `/v1/internal/progress/cron/insight-inputs?userId=${USER}&today=2026-07-15`, invalidStatus: 401 },
  { label: "cron/candidates", method: "GET", path: "/v1/internal/progress/cron/candidates?today=2026-07-15", invalidStatus: 400 },
  { label: "study-sessions/snapshot", method: "GET", path: `/v1/internal/progress/study-sessions/snapshot?userId=${USER}`, invalidStatus: 403 },
  { label: "review-items/snapshot", method: "GET", path: `/v1/internal/progress/review-items/snapshot?userId=${USER}`, invalidStatus: 403 },
  { label: "learner-state-evidence", method: "GET", path: "/v1/internal/progress/learner-state-evidence?limit=5", invalidStatus: 403 },
];

function send(route: Route, headers: Record<string, string>): Promise<Response> {
  return fetch(`${base}${route.path}`, {
    method: route.method,
    headers: route.body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
    body: route.body === undefined ? undefined : JSON.stringify(route.body),
  });
}

describe("W7-B — platform-learning is refused on every other internal Progress route", () => {
  it.each(OTHER_INTERNAL_ROUTES.map((r) => [r.label, r] as const))("%s treats platform-learning exactly like an invalid credential", async (_label, route) => {
    const before = sourceReads.length;
    const learning = await errorBody(await send(route, own("platform-learning")));
    const invalid = await errorBody(await send(route, invalidCredential()));
    expect(learning.status).toBe(route.invalidStatus);
    expect(learning).toEqual(invalid);
    expect(sourceReads.length).toBe(before);
  });

  it("the service-only routes answer platform-learning with the generic 403 credential message", async () => {
    for (const route of OTHER_INTERNAL_ROUTES.filter((r) => r.invalidStatus === 403)) {
      expect(await errorBody(await send(route, own("platform-learning"))), route.label).toEqual({
        status: 403,
        code: "FORBIDDEN",
        message: "Invalid service authentication credential.",
      });
    }
  });
});

describe("W7-B — the existing ceilings are unchanged and the baseline route serves only platform-learning", () => {
  it("read-api is still served on both snapshot routes; platform-preparation on the evidence route", async () => {
    const before = sourceReads.length;
    expect((await fetch(`${base}/v1/internal/progress/study-sessions/snapshot?userId=${USER}`, { headers: own("read-api") })).status).toBe(200);
    expect((await fetch(`${base}/v1/internal/progress/review-items/snapshot?userId=${USER}`, { headers: own("read-api") })).status).toBe(200);
    expect((await fetch(`${base}/v1/internal/progress/learner-state-evidence?limit=5`, { headers: own("platform-preparation") })).status).toBe(200);
    expect(sourceReads.slice(before)).toEqual(["study-sessions", "review-items", "evidence"]);
    // the core workload keeps working on a mixed route
    expect((await send(OTHER_INTERNAL_ROUTES[0], own("core"))).status).toBe(200);
  });

  it("the learning-baseline route serves platform-learning and refuses read-api, platform-preparation and core alike", async () => {
    const path = `${base}/v1/internal/progress/learning-baseline?limit=3`;
    const before = sourceReads.length;
    const ok = await fetch(path, { headers: own("platform-learning") });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ learners: [], nextAfterUserId: null });
    expect(sourceReads.slice(before)).toEqual(["baseline:3"]);
    const invalid = await errorBody(await fetch(path, { headers: invalidCredential() }));
    for (const callerId of ["read-api", "platform-preparation", "core"] as const) {
      expect(await errorBody(await fetch(path, { headers: own(callerId) })), callerId).toEqual(invalid);
    }
    expect(invalid.status).toBe(403);
    expect(sourceReads.length).toBe(before + 1);
  });
});
