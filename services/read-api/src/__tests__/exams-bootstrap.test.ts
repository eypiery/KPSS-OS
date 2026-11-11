/**
 * W4-M — the Exams side of the historical bootstrap: the Exams adapter of the ONE paged-snapshot core (scripted client), the
 * exams attacher over the real L4 schema (embedded PGlite) and the per-source orchestrator composed with the REAL components for
 * the exams source. The core's policy itself is pinned by the Progress / Planner suites; here it is proven to apply
 * identically through the Exams adapter.
 */

import { randomUUID } from "node:crypto";
import type { AssessmentExamLiveState } from "@kpss/contracts";
import { describe, expect, it, vi, beforeAll, afterAll } from "vitest";
import {
  BootstrapInvariantError,
  EXAMS_SNAPSHOT_PAGE_EXAMS,
  createExamsSnapshotAttacher,
  createExamsSnapshotFetcher,
  createPreconditionResolver,
  createSourceBootstrapOrchestrator,
  type AccountEligibilityPort,
  type ExamsL4AttachFunction,
} from "../bootstrap/index.js";
import { ASSESSMENT_EXAMS_SOURCE_NAME } from "../projection/assessment-exams-source.js";
import type { ExamSnapshotPageRequest, ExamSnapshotPageResult, ExamsSnapshotClient } from "../sources/exams-snapshot-client.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import { uniqueProjection } from "./test-support.js";

const USER = "00000000-0000-4000-8000-0000000e1001";
const PREP = "00000000-0000-4000-8000-0000000e1002";
const hex = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

/** Exam n: later n = earlier date, so ascending n is the contract's snapshot order. */
function exam(n: number, userId = USER, results = 1): AssessmentExamLiveState {
  const date = `2026-09-${String(30 - n).padStart(2, "0")}`;
  return {
    userId,
    examId: hex(0x700 + n),
    deleted: false,
    date,
    createdAt: `${date}T12:00:00Z`,
    type: "gk_brans",
    totalQuestions: 60,
    subjectResults: Array.from({ length: results }, (_, k) => ({ subjectId: `ders-${k}`, correct: 30, wrong: 8, blank: 2, net: 28 })),
  };
}

const page = (seq: number, exams: number[], nextCursor: string | null): ExamSnapshotPageResult => ({ outcome: "PAGE", userId: USER, streamSequence: seq, exams: exams.map((n) => exam(n)), nextCursor });

function scripted(results: ExamSnapshotPageResult[]) {
  const calls: ExamSnapshotPageRequest[] = [];
  const client: ExamsSnapshotClient = {
    async fetchExamSnapshotPage(request) {
      calls.push(request);
      const next = results.shift();
      if (!next) throw new Error("script exhausted");
      return next;
    },
  };
  return { client, calls };
}

describe("Exams adapter of the paged-snapshot core", () => {
  it("follows the opaque cursor to the end and assembles every exam (with its results) at one watermark", async () => {
    const s = scripted([page(7, [1, 2], "c1"), page(7, [3], null)]);
    const fetcher = createExamsSnapshotFetcher({ client: s.client, pageLimit: 2, delay: async () => undefined });
    const r = await fetcher.fetchSnapshot({ userId: USER.toUpperCase(), context: { requestId: "r1" } });
    expect(r).toMatchObject({ status: "complete", userId: USER, attempts: 1, watermark: { stream: USER, streamSequence: 7 } });
    if (r.status !== "complete") throw new Error("unreachable");
    expect(r.items.map((e) => e.date)).toEqual(["2026-09-29", "2026-09-28", "2026-09-27"]);
    expect(s.calls.map((c) => c.cursor)).toEqual([undefined, "c1"]);
    expect(s.calls.every((c) => c.userId === USER && c.limit === 2 && c.context?.requestId === "r1")).toBe(true);
  });

  it("W4-M §4.1: without tuning it asks the owner for 50 exams per page on EVERY page", async () => {
    const s = scripted([page(4, [1, 2], "c1"), page(4, [3], null)]);
    const r = await createExamsSnapshotFetcher({ client: s.client, delay: async () => undefined }).fetchSnapshot({ userId: USER });
    expect(r).toMatchObject({ status: "complete", watermark: { streamSequence: 4 } });
    expect(s.calls.map((c) => c.limit)).toEqual([50, 50]);
    expect(EXAMS_SNAPSHOT_PAGE_EXAMS).toBe(50);
  });

  it("applies the core's policy unchanged: drift restarts from page one, the owner's stale signal backs off, exhaustion is SNAPSHOT_WATERMARK_DRIFT", async () => {
    const drift = scripted([page(5, [1], "c1"), page(6, [2], null), page(6, [1], "d1"), page(6, [2], null)]);
    expect(await createExamsSnapshotFetcher({ client: drift.client, delay: async () => undefined }).fetchSnapshot({ userId: USER })).toMatchObject({ status: "complete", attempts: 2, watermark: { streamSequence: 6 } });
    expect(drift.calls.map((c) => c.cursor)).toEqual([undefined, "c1", undefined, "d1"]);

    const delays: number[] = [];
    const stale = scripted([{ outcome: "SNAPSHOT_STALE" }, { outcome: "SNAPSHOT_STALE" }, { outcome: "SNAPSHOT_STALE" }]);
    const r = await createExamsSnapshotFetcher({ client: stale.client, maxStaleRestarts: 2, staleBackoffMs: 10, delay: async (ms) => void delays.push(ms) }).fetchSnapshot({ userId: USER });
    expect(r).toMatchObject({ status: "failed", code: "SNAPSHOT_WATERMARK_DRIFT" });
    expect(delays).toEqual([10, 20]);
  });

  it("every other client outcome is terminal (no retry); an exam on two pages, a repeated cursor and the page bound fail", async () => {
    for (const outcome of [{ outcome: "INVALID_CURSOR" }, { outcome: "AUTH_CONFIG_FAILURE", status: 403 }, { outcome: "INVALID_RESPONSE", reason: "order_violation" }, { outcome: "UNAVAILABLE", reason: "timeout", attempts: 3 }] as ExamSnapshotPageResult[]) {
      const s = scripted([outcome]);
      expect(await createExamsSnapshotFetcher({ client: s.client }).fetchSnapshot({ userId: USER })).toEqual({ status: "failed", userId: USER, code: "SNAPSHOT_UNAVAILABLE", message: `snapshot page unavailable: ${outcome.outcome}` });
      expect(s.calls).toHaveLength(1);
    }
    const dup = await createExamsSnapshotFetcher({ client: scripted([page(1, [1], "a"), page(1, [1], null)]).client }).fetchSnapshot({ userId: USER });
    expect(dup).toEqual({ status: "failed", userId: USER, code: "SNAPSHOT_UNAVAILABLE", message: "a practice exam appears on more than one page" });
    expect(await createExamsSnapshotFetcher({ client: scripted([page(1, [1], "c"), page(1, [2], "c")]).client }).fetchSnapshot({ userId: USER })).toMatchObject({ status: "failed", code: "SNAPSHOT_UNAVAILABLE" });
    expect(await createExamsSnapshotFetcher({ client: scripted([page(1, [1], "a"), page(1, [2], null)]).client, maxPages: 1 }).fetchSnapshot({ userId: USER })).toMatchObject({ status: "failed", code: "SNAPSHOT_UNAVAILABLE" });
  });

  it("bounds pageLimit by the EXAMS contract (1–100) and refuses a non-UUID learner", async () => {
    const { client } = scripted([]);
    expect(() => createExamsSnapshotFetcher({ client, pageLimit: 101 })).toThrow(BootstrapInvariantError);
    expect(() => createExamsSnapshotFetcher({ client, pageLimit: 0 })).toThrow(BootstrapInvariantError);
    expect(() => createExamsSnapshotFetcher({ client, pageLimit: 100 })).not.toThrow();
    await expect(createExamsSnapshotFetcher({ client }).fetchSnapshot({ userId: "nope" })).rejects.toBeInstanceOf(BootstrapInvariantError);
  });
});

describe("exams attacher over the real L4 store", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestL4Database();
  });
  afterAll(async () => {
    await db?.close();
  });

  it("attaches the assembled exams at the watermark in one transaction and reports the outcome; a store failure is sanitized", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const attacher = createExamsSnapshotAttacher({ sql: db.sql, projection, sourceName: ASSESSMENT_EXAMS_SOURCE_NAME, bootstrapMode: "SNAPSHOT_REQUIRED", retry: { maxAttempts: 1 } });
    const exams = [exam(1, userId, 3), exam(2, userId, 0)];
    const r = await attacher.attachSnapshot({ userId: userId.toUpperCase(), preparationId: PREP, watermark: { stream: userId, streamSequence: 4 }, items: exams });
    expect(r).toEqual({ status: "attached", userId, watermark: { stream: userId, streamSequence: 4 }, itemCount: 2, streamState: "LIVE" });
    const rows = await db.sql`SELECT count(*)::int AS n FROM learner_home_exam_subject_results WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid`;
    expect(Number(rows[0].n)).toBe(3);
    const cp = await db.sql`SELECT source_name, last_applied_sequence, stream_state FROM projection_checkpoints WHERE projection_name = ${projection.name} AND source_stream = ${userId}`;
    expect(cp.map((c) => [String(c.source_name), Number(c.last_applied_sequence), String(c.stream_state)])).toEqual([[ASSESSMENT_EXAMS_SOURCE_NAME, 4, "LIVE"]]);

    // an invalid exam is refused by the helper inside the attempt: a typed, sanitized failure, nothing written
    const bad = await attacher.attachSnapshot({ userId, preparationId: PREP, watermark: { stream: userId, streamSequence: 5 }, items: [exam(3, randomUUID())] });
    expect(bad).toEqual({ status: "failed", userId, code: "ATTACHMENT_FAILED", message: "L4 attachment failed (InvalidProjectionInputError)" });
  });

  it("maps the generic request onto the helper's `exams` (test seam) and passes a FENCED outcome through", async () => {
    const attach = vi.fn<ExamsL4AttachFunction>(async () => ({ outcome: "FENCED" }));
    const attacher = createExamsSnapshotAttacher({ sql: db.sql, projection: { name: "p", version: 1 }, sourceName: ASSESSMENT_EXAMS_SOURCE_NAME, bootstrapMode: "SNAPSHOT_REQUIRED", retry: { maxAttempts: 1 }, attach });
    const exams = [exam(1)];
    expect(await attacher.attachSnapshot({ userId: USER, preparationId: PREP, watermark: { stream: USER, streamSequence: 2 }, items: exams })).toEqual({ status: "fenced", userId: USER });
    expect(attach.mock.calls[0][1]).toEqual({ projection: { name: "p", version: 1 }, sourceName: ASSESSMENT_EXAMS_SOURCE_NAME, sourceStream: USER, userId: USER, bootstrapMode: "SNAPSHOT_REQUIRED", watermark: 2, exams, retry: { maxAttempts: 1 } });
  });

  it("the exams orchestrator composes the real components: eligibility → baseline → exam pages → one L4 attach", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const pages: ExamSnapshotPageResult[] = [
      { outcome: "PAGE", userId, streamSequence: 6, exams: [exam(1, userId)], nextCursor: "c1" },
      { outcome: "PAGE", userId, streamSequence: 6, exams: [exam(2, userId)], nextCursor: null },
    ];
    const client: ExamsSnapshotClient = { fetchExamSnapshotPage: vi.fn(async () => pages.shift()!) };
    const eligibility = vi.fn<AccountEligibilityPort["check"]>(async () => ({ outcome: "ELIGIBLE" }));
    const orchestrator = createSourceBootstrapOrchestrator({
      preconditions: createPreconditionResolver({ eligibility: { check: eligibility }, baseline: { resolve: async () => ({ outcome: "SUCCESS", preparationId: PREP }) } }),
      fetcher: createExamsSnapshotFetcher({ client, delay: async () => undefined }),
      attacher: createExamsSnapshotAttacher({ sql: db.sql, projection, sourceName: ASSESSMENT_EXAMS_SOURCE_NAME, bootstrapMode: "SNAPSHOT_REQUIRED", retry: { maxAttempts: 1 } }),
    });
    expect(await orchestrator.bootstrapLearner({ userId })).toEqual({ status: "attached", userId, preparationId: PREP, watermark: { stream: userId, streamSequence: 6 }, itemCount: 2, streamState: "LIVE" });
    expect(client.fetchExamSnapshotPage).toHaveBeenCalledTimes(2);
    const rows = await db.sql`SELECT to_char(exam_date, 'YYYY-MM-DD') AS d FROM learner_home_exams WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid ORDER BY exam_date DESC`;
    expect(rows.map((r) => String(r.d))).toEqual(["2026-09-29", "2026-09-28"]);

    // an ineligible learner never reaches the Exams owner or L4
    eligibility.mockResolvedValueOnce({ outcome: "NOT_ELIGIBLE" });
    const other = randomUUID();
    expect(await orchestrator.bootstrapLearner({ userId: other })).toEqual({ status: "skipped_ineligible", userId: other, reason: "not_eligible" });
    expect(client.fetchExamSnapshotPage).toHaveBeenCalledTimes(2);
  });
});
