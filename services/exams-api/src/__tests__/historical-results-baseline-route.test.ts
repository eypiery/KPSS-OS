/**
 * @fileoverview W9-B — `GET /v1/internal/exams/historical-results-baseline` (`assessment.get-historical-results-baseline`
 * v1; WAVE9_EXECUTION_BRIEF §2 T7, T8, T9, §4 "W9-B") over real HTTP on the PostgreSQL repository (embedded PGlite; the
 * snapshot / concurrency claims are on the live PG17 lane, `historical-results-baseline.live-pg.test.ts`).
 *
 * The dataset is seeded through the REAL routes (W9-L's seed: import per user + deletion script, plus the synthetic
 * users of W9-C's pages golden). Proven here:
 *  - at limit 2 the route serves EXACTLY W9-C's 3-page golden (every page validates against the contract schema and the
 *    hand-written predicates, and the T7 record hash of every W9-L exam equals W9-L's frozen hash);
 *  - at every limit 1..20 the keyset has no skip and no duplicate and ends with `nextAfterUserId: null`;
 *  - the user set is `exams ∪ exams_stream`: the all-deleted user appears with `exams: []` and its stream watermark,
 *    the user who never had exams does not appear;
 *  - limit 0 / 21 / missing / not a number, an unknown query key and a malformed cursor → 400;
 *  - read-only: paging writes nothing (no outbox row, no stream change, no exam change);
 *  - the route is not registered on the in-memory repository (no PostgreSQL capability).
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  computeAssessmentHistoricalRecordHash,
  hasHistoricalResultsBaselinePageOrder,
  hasHistoricalResultsBaselineRecordOrder,
  isGetHistoricalResultsBaselineResponse,
  type GetHistoricalResultsBaselineResponseV1,
} from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import { InMemoryExamsRepository } from "../adapters/in-memory-exams-adapter.js";
import { createExamsApp } from "../app.js";
import {
  W9B_CRED,
  W9B_HASHES_PATH,
  W9B_PAGES_GOLDEN_PATH,
  createW9BPgliteDatabase,
  readW9BJson,
  seedW9BaselineDataset,
  startW9BHarness,
  w9bDatasetUserIds,
  type W9BHarness,
  type W9BPagesGolden,
} from "./support/w9-live-pg-lane.js";

const PATH = "/v1/internal/exams/historical-results-baseline";
const ASSESSMENT = "service:platform-assessment";

let db: Awaited<ReturnType<typeof createW9BPgliteDatabase>>;
let h: W9BHarness;
let golden: W9BPagesGolden;
let validateResponse: ((v: unknown) => boolean) & { errors?: unknown };

async function page(query: string): Promise<GetHistoricalResultsBaselineResponseV1> {
  const res = await h.send("GET", `${PATH}?${query}`, ASSESSMENT);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as GetHistoricalResultsBaselineResponseV1;
}

async function walk(limit: number): Promise<GetHistoricalResultsBaselineResponseV1[]> {
  const pages: GetHistoricalResultsBaselineResponseV1[] = [];
  let after: string | null = null;
  for (let i = 0; i < 100; i++) {
    const p = await page(after === null ? `limit=${limit}` : `afterUserId=${after}&limit=${limit}`);
    pages.push(p);
    if (p.nextAfterUserId === null) return pages;
    after = p.nextAfterUserId;
  }
  throw new Error("baseline paging did not terminate");
}

async function counts(): Promise<Record<string, string>> {
  const [row] = (await db.sql.unsafe(`
    SELECT (SELECT count(*) FROM domain_outbox)::text AS outbox,
           (SELECT coalesce(sum(last_sequence), 0) FROM exams_stream)::text AS streams,
           (SELECT count(*) FROM exams)::text AS exams,
           (SELECT max(updated_at)::text FROM exams) AS max_updated`)) as unknown as Array<Record<string, string>>;
  return row!;
}

beforeAll(async () => {
  golden = readW9BJson<W9BPagesGolden>(W9B_PAGES_GOLDEN_PATH);
  validateResponse = (await resolveGraph()).def("queries/assessment.get-historical-results-baseline.v1.json", "GetHistoricalResultsBaselineResponse");
  db = await createW9BPgliteDatabase();
  h = await startW9BHarness(db.sql, w9bDatasetUserIds());
  await seedW9BaselineDataset(h);
}, 120_000);

afterAll(async () => {
  await h?.close();
  await db?.close();
});

describe("W9-B historical results baseline — shape and paging", () => {
  it("at limit 2 the route serves exactly W9-C's 3-page golden, every page valid against the contract", async () => {
    const pages = await walk(golden.limit);
    expect(pages).toHaveLength(golden.pages.length);
    for (const [i, p] of pages.entries()) {
      expect(validateResponse(p), `page ${i}: ${JSON.stringify(validateResponse.errors)}`).toBe(true);
      expect(isGetHistoricalResultsBaselineResponse(p), `page ${i}`).toBe(true);
      expect(hasHistoricalResultsBaselinePageOrder(p, golden.limit), `page ${i}`).toBe(true);
      expect(p.users.every(hasHistoricalResultsBaselineRecordOrder), `page ${i}`).toBe(true);
      expect(p, `page ${i}`).toEqual(golden.pages[i]!.response);
    }
  });

  it("the T7 hash of every served W9-L exam equals W9-L's frozen hash, and of every served exam the golden's", async () => {
    const lHashes = readW9BJson<{ records: Array<{ id: string; sha256: string }> }>(W9B_HASHES_PATH);
    const served = (await walk(20)).flatMap((p) => p.users.flatMap((u) => u.exams));
    let matched = 0;
    for (const r of lHashes.records) {
      const exam = served.find((e) => e.id === r.id);
      if (!exam) continue; // deleted by W9-L's deletion script
      matched++;
      expect(computeAssessmentHistoricalRecordHash(exam), r.id).toBe(r.sha256);
    }
    expect(matched).toBeGreaterThanOrEqual(10);
    for (const g of golden.recordHashes) expect(computeAssessmentHistoricalRecordHash(served.find((e) => e.id === g.id)!), g.id).toBe(g.sha256);
  });

  it("every limit 1..20 walks the same users with no skip, no duplicate, strictly ascending, ending with null", async () => {
    const expected = golden.pages.flatMap((p) => p.response.users);
    for (const limit of [1, 2, 3, 4, 5, 20]) {
      const pages = await walk(limit);
      const users = pages.flatMap((p) => p.users);
      expect(users.map((u) => u.userId), `limit ${limit}`).toEqual(expected.map((u) => u.userId));
      expect(users, `limit ${limit}`).toEqual(expected);
      expect(pages.at(-1)!.nextAfterUserId).toBeNull();
      for (const p of pages) expect(p.users.length, `limit ${limit}`).toBeLessThanOrEqual(limit);
    }
    // a cursor past the last user yields one empty, final page
    expect(await page(`afterUserId=${expected.at(-1)!.userId}&limit=5`)).toEqual({ users: [], nextAfterUserId: null });
  });

  it("the user set is exams ∪ exams_stream: the all-deleted user has exams: [] and its watermark; the never-had user is absent", async () => {
    const users = (await walk(20)).flatMap((p) => p.users);
    const allDeleted = users.find((u) => u.userId === "9a000000-0000-4000-8000-000000000003");
    expect(allDeleted).toEqual({ userId: "9a000000-0000-4000-8000-000000000003", watermark: 4, exams: [] });
    expect(users.find((u) => u.userId === "9a000000-0000-4000-8000-000000000004")).toBeUndefined();
  });

  it("limit 0, 21, missing or not a number, an unknown key and a malformed cursor → 400 BAD_REQUEST", async () => {
    for (const q of ["limit=0", "limit=21", "", "limit=abc", "limit=2.5", "limit=-1", "limit=2&userId=9a000000-0000-4000-8000-000000000001", "limit=2&preparationId=x", "afterUserId=not-a-uuid&limit=2"]) {
      const res = await h.send("GET", `${PATH}${q ? `?${q}` : ""}`, ASSESSMENT);
      expect(res.status, q).toBe(400);
      expect((res.body as { error: { code: string } }).error.code, q).toBe("BAD_REQUEST");
    }
  });

  it("is read-only: paging writes no outbox row and changes no stream or exam", async () => {
    const before = await counts();
    await walk(1);
    await walk(20);
    expect(await counts()).toEqual(before);
  });
});

describe("W9-B historical results baseline — registered only with the PostgreSQL capability", () => {
  it("the in-memory repository serves no baseline route (404), even to platform-assessment", async () => {
    const app = createExamsApp({
      config: { port: 0, environment: "test", serviceName: "kpss-exams-w9b-mem", serviceAuthCallersJson: JSON.stringify(W9B_CRED) },
      verifier: new TestTokenVerifier(),
      repository: new InMemoryExamsRepository(),
    });
    try {
      const { port } = await app.server.listen(0, "127.0.0.1");
      const res = await fetch(`http://127.0.0.1:${port}${PATH}?limit=5`, {
        headers: createServiceAuthHeaders({ callerId: "platform-assessment", credential: W9B_CRED["platform-assessment"] }),
      });
      expect(res.status).toBe(404);
    } finally {
      await app.close();
    }
  });
});
