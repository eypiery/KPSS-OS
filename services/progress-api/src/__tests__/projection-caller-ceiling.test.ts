/**
 * @fileoverview W4-N D10 — the central projection-read-only caller ceiling, proven on the Progress owner over real HTTP.
 *
 * `read-api` is registered in `PROGRESS_SERVICE_AUTH_CALLERS_JSON` ONLY so it can call the two Progress snapshot
 * routes (study sessions, review items). The same credential must NOT unlock any other internal Progress path
 * (§SEC10 permission ceiling, §SEC12 confused deputy): the mixed user-JWT-or-service `resolveActor` routes and the
 * system-caller cron route treat it EXACTLY like an invalid credential, while the `core` workload keeps working and
 * `read-api` is still served on BOTH snapshot routes (whose caller policy is the only opt-in). The in-memory
 * repositories plus snapshot-source stubs keep this DB-free. Synthetic callers, credentials and learners only.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  GetStudySessionSnapshotRequest,
  GetStudySessionSnapshotResponse,
  ReviewItemSnapshotRequest,
  ReviewItemSnapshotResponse,
} from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createProgressApp, type ProgressAppInstance } from "../app.js";
import { createInMemoryProgressRepositories } from "../adapters/in-memory-progress-repository.js";

const CRED = {
  "read-api": "synthetic-d10-read-api-to-progress-credential",
  core: "synthetic-d10-core-to-progress-credential",
} as const;
const LEGACY = "synthetic-d10-progress-legacy-secret";
const USER = "11111111-aaaa-4000-8000-0000000000a1";
const TASK = "55555555-5555-4000-8000-0000000000a1";

const own = (callerId: keyof typeof CRED, extra: Record<string, string> = {}) =>
  createServiceAuthHeaders({ callerId, credential: CRED[callerId] }, extra);
const invalidCredential = (extra: Record<string, string> = {}) =>
  createServiceAuthHeaders({ callerId: "core", credential: "synthetic-d10-wrong" }, extra);

/** The stable part of an error body (requestId / timestamp differ per request by design). */
async function errorBody(res: Response): Promise<{ status: number; code: string; message: string }> {
  const body = (await res.json()) as { error: { code: string; message: string } };
  return { status: res.status, code: body.error.code, message: body.error.message };
}

const studySessionReads: GetStudySessionSnapshotRequest[] = [];
const reviewItemReads: ReviewItemSnapshotRequest[] = [];

let app: ProgressAppInstance;
let base: string;

beforeAll(async () => {
  app = createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-d10", serviceAuthCallersJson: JSON.stringify(CRED), serviceSecret: LEGACY },
    verifier: new TestTokenVerifier(),
    repositories: {
      ...createInMemoryProgressRepositories(),
      studySessionSource: {
        async getStudySessionSnapshot(request: GetStudySessionSnapshotRequest): Promise<GetStudySessionSnapshotResponse> {
          studySessionReads.push(request);
          return { userId: request.userId, streamSequence: 0, items: [], nextCursor: null };
        },
      },
      reviewItemSource: {
        async getReviewItemSnapshot(request: ReviewItemSnapshotRequest): Promise<ReviewItemSnapshotResponse> {
          reviewItemReads.push(request);
          return { userId: request.userId, streamSequence: 0, reviewItems: [], nextCursor: null };
        },
      },
    },
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
});

afterAll(async () => {
  await app?.close();
});

describe("W4-N D10 — Progress: read-api is refused on every non-snapshot internal path", () => {
  it("POST /v1/internal/progress/tasks/batch-total-questions (resolveActor) treats read-api exactly like an invalid credential", async () => {
    const send = (headers: Record<string, string>) =>
      fetch(`${base}/v1/internal/progress/tasks/batch-total-questions`, {
        method: "POST",
        headers,
        body: JSON.stringify({ userId: USER, taskIds: [TASK] }),
      });
    const json = { "Content-Type": "application/json" };
    const projection = await errorBody(await send(own("read-api", json)));
    const invalid = await errorBody(await send(invalidCredential(json)));
    // falls through to end-user authentication — the learner named by read-api is never read
    expect(projection.status).toBe(401);
    expect(projection).toEqual(invalid);
    expect((await send(own("core", json))).status).toBe(200);
  });

  it("GET /v1/internal/progress/cron/candidates (system caller) treats read-api exactly like an invalid credential", async () => {
    const path = `${base}/v1/internal/progress/cron/candidates?today=2026-07-15`;
    const projection = await errorBody(await fetch(path, { headers: own("read-api") }));
    const invalid = await errorBody(await fetch(path, { headers: invalidCredential() }));
    expect(projection.status).toBe(400);
    expect(projection).toEqual(invalid);
    expect((await fetch(path, { headers: own("core") })).status).toBe(200);
  });
});

describe("W4-N D10 — Progress: read-api is still served on BOTH snapshot routes", () => {
  it("GET /v1/internal/progress/study-sessions/snapshot serves read-api and still refuses core", async () => {
    const before = studySessionReads.length;
    const ok = await fetch(`${base}/v1/internal/progress/study-sessions/snapshot?userId=${USER}`, { headers: own("read-api") });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ userId: USER, streamSequence: 0, items: [], nextCursor: null });
    expect(studySessionReads.slice(before)).toEqual([{ userId: USER }]);

    expect((await fetch(`${base}/v1/internal/progress/study-sessions/snapshot?userId=${USER}`, { headers: own("core") })).status).toBe(403);
    expect(studySessionReads.length).toBe(before + 1);
  });

  it("GET /v1/internal/progress/review-items/snapshot serves read-api and still refuses core", async () => {
    const before = reviewItemReads.length;
    const ok = await fetch(`${base}/v1/internal/progress/review-items/snapshot?userId=${USER}`, { headers: own("read-api") });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ userId: USER, streamSequence: 0, reviewItems: [], nextCursor: null });
    expect(reviewItemReads.slice(before)).toEqual([{ userId: USER }]);

    expect((await fetch(`${base}/v1/internal/progress/review-items/snapshot?userId=${USER}`, { headers: own("core") })).status).toBe(403);
    expect(reviewItemReads.length).toBe(before + 1);
  });
});
