/**
 * @fileoverview W4-N D10 — the central projection-read-only caller ceiling, proven on the Planner owner over real HTTP.
 *
 * `read-api` is registered in `PLANNER_SERVICE_AUTH_CALLERS_JSON` ONLY so it can call the planner day snapshot route.
 * The same credential must NOT unlock any other Planner workload path (§SEC10 permission ceiling, §SEC12 confused
 * deputy): the internal `/v1/internal/planner/pending-closures` route and the mixed user-JWT-or-service
 * `resolveActor` path (explicit `userId` on `/v1/planner/program`) treat it EXACTLY like an invalid credential, while
 * the `core` workload keeps working and `read-api` is still served on the snapshot route (whose caller policy is the
 * only opt-in). The in-memory repository plus a snapshot-source stub keeps this DB-free. Synthetic callers,
 * credentials and learners only.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PlannerDaySnapshotRequest, PlannerDaySnapshotResponse } from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createPlannerApp, type PlannerAppInstance } from "../app.js";
import { InMemoryPlannerRepository } from "../adapters/in-memory-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../adapters/providers.js";
import { MockPlannerClock } from "../domain/clock.js";

const CRED = {
  "read-api": "synthetic-d10-read-api-to-planner-credential",
  core: "synthetic-d10-core-to-planner-credential",
} as const;
const LEGACY = "synthetic-d10-planner-legacy-secret";
const USER = "11111111-aaaa-4000-8000-0000000000f1";

/** The in-memory repository plus a recording day-snapshot source (registers the snapshot route). */
class SnapshotCapablePlannerRepository extends InMemoryPlannerRepository {
  readonly snapshotReads: PlannerDaySnapshotRequest[] = [];
  async getDaySnapshot(request: PlannerDaySnapshotRequest): Promise<PlannerDaySnapshotResponse> {
    this.snapshotReads.push(request);
    return { userId: request.userId, streamSequence: 0, days: [], nextCursor: null };
  }
}

const own = (callerId: keyof typeof CRED) => createServiceAuthHeaders({ callerId, credential: CRED[callerId] });
const invalidCredential = () => createServiceAuthHeaders({ callerId: "core", credential: "synthetic-d10-wrong" });

/** The stable part of an error body (requestId / timestamp differ per request by design). */
async function errorBody(res: Response): Promise<{ status: number; code: string; message: string }> {
  const body = (await res.json()) as { error: { code: string; message: string } };
  return { status: res.status, code: body.error.code, message: body.error.message };
}

let app: PlannerAppInstance;
let base: string;
let repo: SnapshotCapablePlannerRepository;

beforeAll(async () => {
  repo = new SnapshotCapablePlannerRepository();
  app = createPlannerApp({
    config: { port: 0, environment: "test", serviceName: "kpss-planner-d10", serviceAuthCallersJson: JSON.stringify(CRED), serviceSecret: LEGACY },
    verifier: new TestTokenVerifier(),
    repository: repo,
    clock: new MockPlannerClock("2026-07-15"),
    progressProvider: new InMemoryPlannerProgressProvider(),
    settingsProvider: new InMemoryPlannerSettingsProvider(),
    curriculumProvider: new CanonicalPlannerCurriculumProvider(),
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
  await repo.ensureProvisioned(USER, "2026-07-15", new CanonicalPlannerCurriculumProvider());
});

afterAll(async () => {
  await app?.close();
});

describe("W4-N D10 — Planner: read-api is refused on every non-snapshot workload path", () => {
  it("GET /v1/internal/planner/pending-closures refuses read-api exactly like an invalid credential (403), and serves core", async () => {
    const path = `${base}/v1/internal/planner/pending-closures?perUserLimit=2&totalLimit=50`;
    const projection = await errorBody(await fetch(path, { headers: own("read-api") }));
    const invalid = await errorBody(await fetch(path, { headers: invalidCredential() }));
    expect(projection.status).toBe(403);
    expect(projection).toEqual(invalid);
    expect((await fetch(path, { headers: own("core") })).status).toBe(200);
  });

  it("the resolveActor service path (/v1/planner/program?userId=…) does not accept read-api as a workload principal", async () => {
    const path = `${base}/v1/planner/program?userId=${USER}`;
    const projection = await errorBody(await fetch(path, { headers: own("read-api") }));
    const invalid = await errorBody(await fetch(path, { headers: invalidCredential() }));
    // falls through to end-user authentication, exactly as an invalid credential does — no learner named by read-api is read
    expect(projection.status).toBe(401);
    expect(projection).toEqual(invalid);
    expect((await fetch(path, { headers: own("core") })).status).toBe(200);
  });
});

describe("W4-N D10 — Planner: read-api is still served on its snapshot route", () => {
  it("GET /v1/internal/planner/days/snapshot serves read-api (the policy's opt-in) and still refuses core", async () => {
    const before = repo.snapshotReads.length;
    const ok = await fetch(`${base}/v1/internal/planner/days/snapshot?userId=${USER}`, { headers: own("read-api") });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ userId: USER, streamSequence: 0, days: [], nextCursor: null });
    expect(repo.snapshotReads.slice(before)).toEqual([{ userId: USER }]);

    const other = await fetch(`${base}/v1/internal/planner/days/snapshot?userId=${USER}`, { headers: own("core") });
    expect(other.status).toBe(403);
    expect(repo.snapshotReads.length).toBe(before + 1);
  });
});
