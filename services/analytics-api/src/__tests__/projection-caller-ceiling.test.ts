/**
 * @fileoverview W4-N D10 — the central projection-read-only caller ceiling, proven on the Analytics owner over real HTTP.
 *
 * `read-api` is registered in `ANALYTICS_SERVICE_AUTH_CALLERS_JSON` ONLY so it can call the insight snapshot route.
 * The same credential must NOT unlock any other internal Analytics route (§SEC10 permission ceiling, §SEC12 confused
 * deputy): `/v1/internal/insights/reconcile` and `/v1/internal/insights/active` refuse it with the SAME 403 body as an
 * invalid credential, while the `core` workload keeps working and `read-api` is still served on the snapshot route
 * (whose caller policy is the only opt-in). The in-memory repository plus a snapshot-source stub keeps this DB-free.
 * Synthetic callers, credentials and learners only.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { InsightSnapshotRequest, InsightSnapshotResponse } from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { InMemoryInsightsRepository } from "../adapters/in-memory-insights-repository.js";
import { createAnalyticsApp, type AnalyticsAppInstance } from "../app.js";

const CRED = {
  "read-api": "synthetic-d10-read-api-to-analytics-credential",
  core: "synthetic-d10-core-to-analytics-credential",
} as const;
const LEGACY = "synthetic-d10-analytics-legacy-secret";
const USER = "11111111-aaaa-4000-8000-0000000000d1";
const DENIAL = "Invalid service authentication credential.";

/** The in-memory repository plus a recording insight-snapshot source (registers the snapshot route). */
class SnapshotCapableInsightsRepository extends InMemoryInsightsRepository {
  readonly snapshotReads: InsightSnapshotRequest[] = [];
  async getInsightSnapshot(request: InsightSnapshotRequest): Promise<InsightSnapshotResponse> {
    this.snapshotReads.push(request);
    return { userId: request.userId, streamSequence: 0, insights: [], nextCursor: null };
  }
}

const own = (callerId: keyof typeof CRED, extra: Record<string, string> = {}) =>
  createServiceAuthHeaders({ callerId, credential: CRED[callerId] }, extra);

let app: AnalyticsAppInstance;
let base: string;
let repo: SnapshotCapableInsightsRepository;

beforeAll(async () => {
  repo = new SnapshotCapableInsightsRepository();
  app = createAnalyticsApp({
    config: { port: 0, environment: "test", serviceName: "kpss-analytics-d10", serviceAuthCallersJson: JSON.stringify(CRED), serviceSecret: LEGACY },
    verifier: new TestTokenVerifier(),
    insightsRepository: repo,
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
});

afterAll(async () => {
  await app?.close();
});

/** The stable part of an error body (requestId / timestamp differ per request by design). */
async function errorBody(res: Response): Promise<{ code: string; message: string }> {
  const body = (await res.json()) as { error: { code: string; message: string } };
  return { code: body.error.code, message: body.error.message };
}

describe("W4-N D10 — Analytics: read-api is refused on every non-snapshot internal route", () => {
  it("POST /v1/internal/insights/reconcile refuses read-api with the SAME 403 as an invalid credential (and core is served)", async () => {
    const body = JSON.stringify({ userId: USER, signals: [], evaluatedTopicIds: [] });
    const send = (headers: Record<string, string>) =>
      fetch(`${base}/v1/internal/insights/reconcile`, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body });

    const projection = await send(own("read-api"));
    const invalid = await send(createServiceAuthHeaders({ callerId: "core", credential: "synthetic-d10-wrong" }));
    expect(projection.status).toBe(403);
    expect(invalid.status).toBe(403);
    const projectionError = await errorBody(projection);
    expect(projectionError).toEqual(await errorBody(invalid));
    expect(projectionError.message).toBe(DENIAL);

    expect((await send(own("core"))).status).toBe(200);
  });

  it("GET /v1/internal/insights/active refuses read-api (403) and serves core", async () => {
    const get = (headers: Record<string, string>) => fetch(`${base}/v1/internal/insights/active?userId=${USER}`, { headers });
    const projection = await get(own("read-api"));
    expect(projection.status).toBe(403);
    expect((await errorBody(projection)).message).toBe(DENIAL);
    expect((await get(own("core"))).status).toBe(200);
  });
});

describe("W4-N D10 — Analytics: read-api is still served on its snapshot route", () => {
  it("GET /v1/internal/insights/snapshot serves read-api (the policy's opt-in) and still refuses core", async () => {
    const before = repo.snapshotReads.length;
    const ok = await fetch(`${base}/v1/internal/insights/snapshot?userId=${USER}`, { headers: own("read-api") });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ userId: USER, streamSequence: 0, insights: [], nextCursor: null });
    expect(repo.snapshotReads.slice(before)).toEqual([{ userId: USER }]);

    const other = await fetch(`${base}/v1/internal/insights/snapshot?userId=${USER}`, { headers: own("core") });
    expect(other.status).toBe(403);
    expect(repo.snapshotReads.length).toBe(before + 1);
  });
});
