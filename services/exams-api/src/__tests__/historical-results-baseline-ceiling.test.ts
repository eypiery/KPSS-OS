/**
 * @fileoverview W9-B — the caller ceiling of the Exams historical-results-baseline route over real HTTP
 * (WAVE9_EXECUTION_BRIEF §2 T9, §4 "W9-B"; the `projection-caller-ceiling.test.ts` form).
 *
 *  - The baseline route admits EXACTLY `platform-assessment`. `read-api`, `core`, `platform-preparation`, an
 *    unregistered caller id and the Stage-0 universal-secret principal all get the SAME 403 body as an invalid
 *    credential, BEFORE the query is parsed (an invalid `limit` still yields 403, never 400) and before the source is read.
 *  - The `platform-assessment` credential unlocks NOTHING else: the same 403 on the internal routes `/trend-inputs`,
 *    `/ai-context`, `/snapshot` and the W3-N1 learner-state evidence route (central ceiling
 *    `ASSESSMENT_BASELINE_ONLY_CALLER_IDS`), while each route's own caller is still served.
 *  - On the user-JWT route `/v1/exams` a service call without a Bearer token gets 401 (`requireAuthenticatedUser`) and no
 *    data.
 * The in-memory repository plus a capability stub keeps this DB-free. Synthetic callers, credentials and learners only.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AssessmentExamSnapshotRequest, AssessmentExamSnapshotResponse, GetHistoricalResultsBaselineResponseV1 } from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders, type LearnerStateEvidenceRow } from "@kpss/service-core";
import { InMemoryExamsRepository } from "../adapters/in-memory-exams-adapter.js";
import { createExamsApp, type ExamsAppInstance } from "../app.js";

const CRED = {
  "platform-assessment": "synthetic-w9b-ceiling-platform-assessment-credential",
  "platform-preparation": "synthetic-w9b-ceiling-platform-preparation-credential",
  "read-api": "synthetic-w9b-ceiling-read-api-credential",
  core: "synthetic-w9b-ceiling-core-credential",
} as const;
type Caller = keyof typeof CRED;
const LEGACY = "synthetic-w9b-ceiling-legacy-secret";
const USER = "11111111-aaaa-4000-8000-0000000009b1";
const DENIAL = "Invalid service authentication credential.";
const BASELINE = "/v1/internal/exams/historical-results-baseline";

/** The in-memory repository plus recording stubs of the three PostgreSQL-only capabilities (all three routes register). */
class CapableExamsRepository extends InMemoryExamsRepository {
  readonly baselineReads: Array<{ afterUserId: string | null; limit: number }> = [];
  readonly snapshotReads: AssessmentExamSnapshotRequest[] = [];
  readonly evidenceReads: Array<{ afterUserId: string | null; limit: number }> = [];
  async listHistoricalResultsBaseline(afterUserId: string | null, limit: number): Promise<GetHistoricalResultsBaselineResponseV1> {
    this.baselineReads.push({ afterUserId, limit });
    return { users: [{ userId: USER, watermark: 0, exams: [] }], nextAfterUserId: null };
  }
  async getExamSnapshot(request: AssessmentExamSnapshotRequest): Promise<AssessmentExamSnapshotResponse> {
    this.snapshotReads.push(request);
    return { userId: request.userId, streamSequence: 0, exams: [], nextCursor: null };
  }
  async listLearnerStateEvidence(afterUserId: string | null, limit: number): Promise<readonly LearnerStateEvidenceRow[]> {
    this.evidenceReads.push({ afterUserId, limit });
    return [];
  }
}

const own = (callerId: Caller) => createServiceAuthHeaders({ callerId, credential: CRED[callerId] });
const invalid = () => createServiceAuthHeaders({ callerId: "core", credential: "synthetic-w9b-wrong" });

async function errorBody(res: Response): Promise<{ code: string; message: string }> {
  const body = (await res.json()) as { error: { code: string; message: string } };
  return { code: body.error.code, message: body.error.message };
}

let app: ExamsAppInstance;
let base: string;
let repo: CapableExamsRepository;
let invalidBody: { code: string; message: string };

beforeAll(async () => {
  repo = new CapableExamsRepository();
  app = createExamsApp({
    config: { port: 0, environment: "test", serviceName: "kpss-exams-w9b-ceiling", serviceAuthCallersJson: JSON.stringify(CRED), serviceSecret: LEGACY },
    verifier: new TestTokenVerifier(),
    repository: repo,
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
  const res = await fetch(`${base}${BASELINE}?limit=5`, { headers: invalid() });
  expect(res.status).toBe(403);
  invalidBody = await errorBody(res);
  expect(invalidBody.message).toBe(DENIAL);
});

afterAll(async () => {
  await app?.close();
});

describe("W9-B ceiling — the baseline route admits exactly platform-assessment", () => {
  it("platform-assessment is served (and its cursor reaches the source lowercased)", async () => {
    const before = repo.baselineReads.length;
    const res = await fetch(`${base}${BASELINE}?afterUserId=${USER.toUpperCase()}&limit=7`, { headers: own("platform-assessment") });
    expect(res.status).toBe(200);
    expect(repo.baselineReads.slice(before)).toEqual([{ afterUserId: USER, limit: 7 }]);
  });

  const deniedCallers: Array<[string, () => Record<string, string>]> = [
    ["read-api", () => own("read-api")],
    ["core", () => own("core")],
    ["platform-preparation", () => own("platform-preparation")],
    ["an unregistered service caller", () => createServiceAuthHeaders({ callerId: "platform-learning", credential: "synthetic-w9b-unregistered" })],
    ["the Stage-0 universal secret", () => ({ "x-service-auth": LEGACY, "x-service-caller": "platform-assessment" })],
    ["no credential", () => ({})],
  ];
  for (const [label, headers] of deniedCallers) {
    it(`${label} gets the SAME 403 as an invalid credential, before parsing (limit=0 still 403) and before the source`, async () => {
      const before = repo.baselineReads.length;
      for (const q of ["limit=5", "limit=0", "limit=21&bogus=1"]) {
        const res = await fetch(`${base}${BASELINE}?${q}`, { headers: headers() });
        expect(res.status, `${label} ${q}`).toBe(403);
        expect(await errorBody(res), `${label} ${q}`).toEqual(invalidBody);
      }
      expect(repo.baselineReads.length).toBe(before);
    });
  }
});

describe("W9-B ceiling — the platform-assessment credential unlocks no other Exams route", () => {
  const cases: Array<{ path: string; servedBy: Caller; reads: () => number }> = [
    { path: `/v1/internal/exams/trend-inputs?userId=${USER}`, servedBy: "core", reads: () => 0 },
    { path: `/v1/internal/exams/ai-context?userId=${USER}&limit=3`, servedBy: "core", reads: () => 0 },
    { path: `/v1/internal/exams/snapshot?userId=${USER}`, servedBy: "read-api", reads: () => repo.snapshotReads.length },
    { path: `/v1/internal/exams/learner-state-evidence?limit=5`, servedBy: "platform-preparation", reads: () => repo.evidenceReads.length },
  ];
  for (const c of cases) {
    it(`${c.path.split("?")[0]} refuses platform-assessment with the SAME 403 (and ${c.servedBy} is served)`, async () => {
      const before = c.reads();
      const res = await fetch(`${base}${c.path}`, { headers: own("platform-assessment") });
      expect(res.status).toBe(403);
      expect(await errorBody(res)).toEqual(invalidBody);
      expect(c.reads()).toBe(before);
      expect((await fetch(`${base}${c.path}`, { headers: own(c.servedBy) })).status).toBe(200);
    });
  }

  it("the user-JWT route /v1/exams answers a service call without a Bearer token with 401 and no data", async () => {
    for (const caller of ["platform-assessment", "core"] as const) {
      const res = await fetch(`${base}/v1/exams`, { headers: own(caller) });
      expect(res.status, caller).toBe(401);
      const body = (await res.json()) as Record<string, unknown>;
      // the error envelope only: `{success: false, error}`, never an exam list
      expect(Object.keys(body).sort(), caller).toEqual(["error", "success"]);
      expect(body.success, caller).toBe(false);
      expect(JSON.stringify(body), caller).not.toMatch(/"(exams|items|data)"/);
    }
  });
});
