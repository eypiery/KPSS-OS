/**
 * @fileoverview W10-H — the `ai-api` caller ceiling on the Exams owner over real HTTP (WAVE10_EXECUTION_BRIEF §4 "W10-H").
 *
 * `ai-api` holds an Exams pair credential SOLELY for `GET /v1/internal/exams/ai-context` (the owner opt-in).
 * The same credential must not unlock any other Exams route — mutating or non-allowlisted read (SEC10 / SEC12):
 *  - `/v1/internal/exams/trend-inputs`, `/snapshot`, `/learner-state-evidence` and `/historical-results-baseline`
 *    refuse `ai-api` with the exact same 403 `"Invalid service authentication credential."` as an invalid credential,
 *    with zero source reads;
 *  - user-JWT routes (`POST /v1/exams`, `GET /v1/exams`) answer 401 and create/return no exam;
 *  - existing ceilings (`read-api`, `platform-preparation`, `platform-assessment`) stay unchanged and cannot call
 *    `ai-context`.
 * In-memory repository plus capability stubs keep this DB-free. Synthetic callers, credentials and learners only.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  AssessmentExamSnapshotRequest,
  AssessmentExamSnapshotResponse,
  GetHistoricalResultsBaselineResponseV1,
} from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders, type LearnerStateEvidenceRow } from "@kpss/service-core";
import { InMemoryExamsRepository } from "../adapters/in-memory-exams-adapter.js";
import { createExamsApp, type ExamsAppInstance } from "../app.js";

const CRED = {
  "ai-api": "synthetic-w10h-ceiling-ai-api-credential",
  core: "synthetic-w10h-ceiling-core-credential",
  "read-api": "synthetic-w10h-ceiling-read-api-credential",
  "platform-preparation": "synthetic-w10h-ceiling-platform-preparation-credential",
  "platform-assessment": "synthetic-w10h-ceiling-platform-assessment-credential",
} as const;
type Caller = keyof typeof CRED;
const LEGACY = "synthetic-w10h-ceiling-legacy-secret";
const USER = "11111111-aaaa-4000-8000-0000000000e9";
const DENIAL = "Invalid service authentication credential.";

class CapableExamsRepository extends InMemoryExamsRepository {
  readonly baselineReads: Array<{ afterUserId: string | null; limit: number }> = [];
  readonly snapshotReads: AssessmentExamSnapshotRequest[] = [];
  readonly evidenceReads: Array<{ afterUserId: string | null; limit: number }> = [];

  async listHistoricalResultsBaseline(
    afterUserId: string | null,
    limit: number,
  ): Promise<GetHistoricalResultsBaselineResponseV1> {
    this.baselineReads.push({ afterUserId, limit });
    return { users: [], nextAfterUserId: null };
  }

  async getExamSnapshot(request: AssessmentExamSnapshotRequest): Promise<AssessmentExamSnapshotResponse> {
    this.snapshotReads.push(request);
    return { userId: request.userId, streamSequence: 0, exams: [], nextCursor: null };
  }

  async listLearnerStateEvidence(
    afterUserId: string | null,
    limit: number,
  ): Promise<readonly LearnerStateEvidenceRow[]> {
    this.evidenceReads.push({ afterUserId, limit });
    return [];
  }
}

const own = (callerId: Caller) => createServiceAuthHeaders({ callerId, credential: CRED[callerId] });
const invalid = () => createServiceAuthHeaders({ callerId: "core", credential: "synthetic-w10h-wrong" });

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
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-exams-w10h-ceiling",
      serviceAuthCallersJson: JSON.stringify(CRED),
      serviceSecret: LEGACY,
    },
    verifier: new TestTokenVerifier(),
    repository: repo,
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
  const res = await fetch(`${base}/v1/internal/exams/trend-inputs?userId=${USER}`, { headers: invalid() });
  expect(res.status).toBe(403);
  invalidBody = await errorBody(res);
  expect(invalidBody.message).toBe(DENIAL);
});

afterAll(async () => {
  await app?.close();
});

describe("W10-H — ai-api is refused on every non-allowlisted Exams route", () => {
  const refusedInternalReads: Array<{ path: string; servedBy: Caller; reads: () => number }> = [
    { path: `/v1/internal/exams/trend-inputs?userId=${USER}`, servedBy: "core", reads: () => 0 },
    { path: `/v1/internal/exams/snapshot?userId=${USER}`, servedBy: "read-api", reads: () => repo.snapshotReads.length },
    { path: "/v1/internal/exams/learner-state-evidence?limit=5", servedBy: "platform-preparation", reads: () => repo.evidenceReads.length },
    { path: "/v1/internal/exams/historical-results-baseline?limit=5", servedBy: "platform-assessment", reads: () => repo.baselineReads.length },
  ];

  for (const c of refusedInternalReads) {
    it(`${c.path.split("?")[0]} refuses ai-api with the SAME 403 as an invalid credential (and ${c.servedBy} is served)`, async () => {
      const before = c.reads();
      const res = await fetch(`${base}${c.path}`, { headers: own("ai-api") });
      expect(res.status).toBe(403);
      expect(await errorBody(res)).toEqual(invalidBody);
      expect(c.reads()).toBe(before);
      expect((await fetch(`${base}${c.path}`, { headers: own(c.servedBy) })).status).toBe(200);
    });
  }

  it("mutating and user-JWT routes (POST /v1/exams, GET /v1/exams) refuse ai-api with 401 and write nothing", async () => {
    const before = (await repo.listExams(USER, {})).items.length;
    const postRes = await fetch(`${base}/v1/exams`, {
      method: "POST",
      headers: { ...own("ai-api"), "Content-Type": "application/json" },
      body: JSON.stringify({
        date: "2026-07-15",
        name: "Unauthorized",
        type: "genel_deneme",
        durationMin: 130,
        totalQuestions: 120,
        subjectResults: [],
        topicResults: [],
      }),
    });
    expect(postRes.status).toBe(401);
    expect((await repo.listExams(USER, {})).items.length).toBe(before);

    const getRes = await fetch(`${base}/v1/exams`, { headers: own("ai-api") });
    expect(getRes.status).toBe(401);
    const body = (await getRes.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["error", "success"]);
    expect(body.success).toBe(false);
  });
});

describe("W10-H — ai-api is served on its ai-context opt-in and other ceiling callers are refused", () => {
  it("GET /v1/internal/exams/ai-context serves ai-api and core, and refuses other ceiling callers with the SAME 403", async () => {
    const path = `${base}/v1/internal/exams/ai-context?userId=${USER}&limit=5`;
    const aiRes = await fetch(path, { headers: own("ai-api") });
    expect(aiRes.status).toBe(200);
    expect(await aiRes.json()).toEqual({ recentExams: [] });

    const coreRes = await fetch(path, { headers: own("core") });
    expect(coreRes.status).toBe(200);

    for (const other of ["read-api", "platform-preparation", "platform-assessment"] as const) {
      const denied = await fetch(path, { headers: own(other) });
      expect(denied.status, other).toBe(403);
      expect(await errorBody(denied), other).toEqual(invalidBody);
    }
  });
});
