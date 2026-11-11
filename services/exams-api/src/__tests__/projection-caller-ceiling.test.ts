/**
 * @fileoverview W4-N D10 — the central projection-read-only caller ceiling, proven on the Exams owner over real HTTP.
 *
 * `read-api` is registered in `EXAMS_SERVICE_AUTH_CALLERS_JSON` ONLY so it can call the exam snapshot route. The same
 * credential must NOT unlock the other internal Exams routes (§SEC10 permission ceiling, §SEC12 confused deputy):
 * `/v1/internal/exams/trend-inputs` and `/v1/internal/exams/ai-context` refuse it with the SAME 403 body as an invalid
 * credential, while the `core` workload keeps working and `read-api` is still served on the snapshot route (whose
 * caller policy is the only opt-in). The in-memory repository plus a snapshot-source stub keeps this DB-free.
 * Synthetic callers, credentials and learners only.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AssessmentExamSnapshotRequest, AssessmentExamSnapshotResponse } from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { InMemoryExamsRepository } from "../adapters/in-memory-exams-adapter.js";
import { createExamsApp, type ExamsAppInstance } from "../app.js";

const CRED = {
  "read-api": "synthetic-d10-read-api-to-exams-credential",
  core: "synthetic-d10-core-to-exams-credential",
} as const;
const LEGACY = "synthetic-d10-exams-legacy-secret";
const USER = "11111111-aaaa-4000-8000-0000000000e1";
const DENIAL = "Invalid service authentication credential.";

/** The in-memory repository plus a recording exam-snapshot source (registers the snapshot route). */
class SnapshotCapableExamsRepository extends InMemoryExamsRepository {
  readonly snapshotReads: AssessmentExamSnapshotRequest[] = [];
  async getExamSnapshot(request: AssessmentExamSnapshotRequest): Promise<AssessmentExamSnapshotResponse> {
    this.snapshotReads.push(request);
    return { userId: request.userId, streamSequence: 0, exams: [], nextCursor: null };
  }
}

const own = (callerId: keyof typeof CRED) => createServiceAuthHeaders({ callerId, credential: CRED[callerId] });

/** The stable part of an error body (requestId / timestamp differ per request by design). */
async function errorBody(res: Response): Promise<{ code: string; message: string }> {
  const body = (await res.json()) as { error: { code: string; message: string } };
  return { code: body.error.code, message: body.error.message };
}

let app: ExamsAppInstance;
let base: string;
let repo: SnapshotCapableExamsRepository;

beforeAll(async () => {
  repo = new SnapshotCapableExamsRepository();
  app = createExamsApp({
    config: { port: 0, environment: "test", serviceName: "kpss-exams-d10", serviceAuthCallersJson: JSON.stringify(CRED), serviceSecret: LEGACY },
    verifier: new TestTokenVerifier(),
    repository: repo,
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
});

afterAll(async () => {
  await app?.close();
});

describe("W4-N D10 — Exams: read-api is refused on every non-snapshot internal route", () => {
  for (const path of [`/v1/internal/exams/trend-inputs?userId=${USER}`, `/v1/internal/exams/ai-context?userId=${USER}&limit=3`]) {
    it(`${path.split("?")[0]} refuses read-api with the SAME 403 as an invalid credential (and core is served)`, async () => {
      const projection = await fetch(`${base}${path}`, { headers: own("read-api") });
      const invalid = await fetch(`${base}${path}`, { headers: createServiceAuthHeaders({ callerId: "core", credential: "synthetic-d10-wrong" }) });
      expect(projection.status).toBe(403);
      expect(invalid.status).toBe(403);
      const projectionError = await errorBody(projection);
      expect(projectionError).toEqual(await errorBody(invalid));
      expect(projectionError.message).toBe(DENIAL);

      expect((await fetch(`${base}${path}`, { headers: own("core") })).status).toBe(200);
    });
  }
});

describe("W4-N D10 — Exams: read-api is still served on its snapshot route", () => {
  it("GET /v1/internal/exams/snapshot serves read-api (the policy's opt-in) and still refuses core", async () => {
    const before = repo.snapshotReads.length;
    const ok = await fetch(`${base}/v1/internal/exams/snapshot?userId=${USER}`, { headers: own("read-api") });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ userId: USER, streamSequence: 0, exams: [], nextCursor: null });
    expect(repo.snapshotReads.slice(before)).toEqual([{ userId: USER }]);

    const other = await fetch(`${base}/v1/internal/exams/snapshot?userId=${USER}`, { headers: own("core") });
    expect(other.status).toBe(403);
    expect(repo.snapshotReads.length).toBe(before + 1);
  });
});
