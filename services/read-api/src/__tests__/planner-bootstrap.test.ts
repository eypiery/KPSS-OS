/**
 * W4-L — the Planner side of the historical bootstrap: the Planner adapter of the ONE paged-snapshot core (scripted client),
 * the planner attacher over the real L4 schema (embedded PGlite) and the per-source orchestrator composed with the REAL
 * components for the planner source. The core's policy itself is pinned by the unchanged Progress fetcher suite; here it is
 * proven to apply identically through the Planner adapter.
 */

import { randomUUID } from "node:crypto";
import type { PlannerDayState } from "@kpss/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  BootstrapInvariantError,
  createPagedSnapshotFetcher,
  createPlannerSnapshotAttacher,
  createPlannerSnapshotFetcher,
  createPreconditionResolver,
  PLANNER_SNAPSHOT_PAGE_DAYS,
  createSourceBootstrapOrchestrator,
  type AccountEligibilityPort,
  type PlannerL4AttachFunction,
} from "../bootstrap/index.js";
import { PLANNER_DAYS_SOURCE_NAME } from "../projection/planner-days-source.js";
import type { PlannerDaySnapshotPageRequest, PlannerDaySnapshotPageResult, PlannerSnapshotClient } from "../sources/planner-snapshot-client.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import { uniqueProjection } from "./test-support.js";

const USER = "00000000-0000-4000-8000-0000000d0001";
const PREP = "00000000-0000-4000-8000-0000000d0002";
const hex = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

function day(n: number, userId = USER, tasks = 1): PlannerDayState {
  return {
    userId,
    programDayId: hex(0x500 + n),
    date: `2026-09-${String(n).padStart(2, "0")}`,
    dayNumber: n,
    phase: "deneme",
    isBuffer: false,
    isRestDay: false,
    isExamDay: n === 28,
    closed: false,
    tasks: Array.from({ length: tasks }, (_, k) => ({ taskId: hex(0x9000 + n * 10 + k), type: "deneme" as const, status: "bekliyor" as const, title: `Deneme ${n}`, subjectKey: null, topicKey: null, targetQuestions: 120, carried: false, sortOrder: k })),
  };
}

const page = (seq: number, days: number[], nextCursor: string | null): PlannerDaySnapshotPageResult => ({ outcome: "PAGE", userId: USER, streamSequence: seq, days: days.map((n) => day(n)), nextCursor });

function scripted(results: PlannerDaySnapshotPageResult[]) {
  const calls: PlannerDaySnapshotPageRequest[] = [];
  const client: PlannerSnapshotClient = {
    async fetchPlannerDaySnapshotPage(request) {
      calls.push(request);
      const next = results.shift();
      if (!next) throw new Error("script exhausted");
      return next;
    },
  };
  return { client, calls };
}

describe("Planner adapter of the paged-snapshot core", () => {
  it("follows the opaque cursor to the end and assembles every day (with its tasks) at one watermark", async () => {
    const s = scripted([page(7, [1, 2], "c1"), page(7, [3], null)]);
    const fetcher = createPlannerSnapshotFetcher({ client: s.client, pageLimit: 2, delay: async () => undefined });
    const r = await fetcher.fetchSnapshot({ userId: USER.toUpperCase(), context: { requestId: "r1" } });
    expect(r).toMatchObject({ status: "complete", userId: USER, attempts: 1, watermark: { stream: USER, streamSequence: 7 } });
    if (r.status !== "complete") throw new Error("unreachable");
    expect(r.items.map((d) => d.date)).toEqual(["2026-09-01", "2026-09-02", "2026-09-03"]);
    expect(s.calls.map((c) => c.cursor)).toEqual([undefined, "c1"]);
    expect(s.calls.every((c) => c.userId === USER && c.limit === 2 && c.context?.requestId === "r1")).toBe(true);
  });

  it("W4-L D7: without tuning it asks the owner for 10 days per page on EVERY page", async () => {
    const s = scripted([page(4, [1, 2], "c1"), page(4, [3], null)]);
    const r = await createPlannerSnapshotFetcher({ client: s.client, delay: async () => undefined }).fetchSnapshot({ userId: USER });
    expect(r).toMatchObject({ status: "complete", watermark: { streamSequence: 4 } });
    expect(s.calls.map((c) => c.limit)).toEqual([10, 10]);
    expect(PLANNER_SNAPSHOT_PAGE_DAYS).toBe(10);
  });

  it("applies the core's policy unchanged: drift restarts from page one, the owner's stale signal backs off, exhaustion is SNAPSHOT_WATERMARK_DRIFT", async () => {
    const drift = scripted([page(5, [1], "c1"), page(6, [2], null), page(6, [1], "d1"), page(6, [2], null)]);
    expect(await createPlannerSnapshotFetcher({ client: drift.client, delay: async () => undefined }).fetchSnapshot({ userId: USER })).toMatchObject({ status: "complete", attempts: 2, watermark: { streamSequence: 6 } });
    expect(drift.calls.map((c) => c.cursor)).toEqual([undefined, "c1", undefined, "d1"]);

    const delays: number[] = [];
    const stale = scripted([{ outcome: "SNAPSHOT_STALE" }, { outcome: "SNAPSHOT_STALE" }, { outcome: "SNAPSHOT_STALE" }]);
    const r = await createPlannerSnapshotFetcher({ client: stale.client, maxStaleRestarts: 2, staleBackoffMs: 10, delay: async (ms) => void delays.push(ms) }).fetchSnapshot({ userId: USER });
    expect(r).toMatchObject({ status: "failed", code: "SNAPSHOT_WATERMARK_DRIFT" });
    expect(delays).toEqual([10, 20]);
  });

  it("every other client outcome is terminal (no retry); a day on two pages, a repeated cursor and the page bound fail", async () => {
    for (const outcome of [{ outcome: "INVALID_CURSOR" }, { outcome: "AUTH_CONFIG_FAILURE", status: 403 }, { outcome: "INVALID_RESPONSE", reason: "order_violation" }, { outcome: "UNAVAILABLE", reason: "timeout", attempts: 3 }] as PlannerDaySnapshotPageResult[]) {
      const s = scripted([outcome]);
      expect(await createPlannerSnapshotFetcher({ client: s.client }).fetchSnapshot({ userId: USER })).toEqual({ status: "failed", userId: USER, code: "SNAPSHOT_UNAVAILABLE", message: `snapshot page unavailable: ${outcome.outcome}` });
      expect(s.calls).toHaveLength(1);
    }
    const dup = await createPlannerSnapshotFetcher({ client: scripted([page(1, [1], "a"), page(1, [1], null)]).client }).fetchSnapshot({ userId: USER });
    expect(dup).toEqual({ status: "failed", userId: USER, code: "SNAPSHOT_UNAVAILABLE", message: "a program day appears on more than one page" });
    expect(await createPlannerSnapshotFetcher({ client: scripted([page(1, [1], "c"), page(1, [2], "c")]).client }).fetchSnapshot({ userId: USER })).toMatchObject({ status: "failed", code: "SNAPSHOT_UNAVAILABLE" });
    expect(await createPlannerSnapshotFetcher({ client: scripted([page(1, [1], "a"), page(1, [2], null)]).client, maxPages: 1 }).fetchSnapshot({ userId: USER })).toMatchObject({ status: "failed", code: "SNAPSHOT_UNAVAILABLE" });
  });

  it("bounds pageLimit by the PLANNER contract (1–100), not the Progress one, and refuses a non-UUID learner", async () => {
    const { client } = scripted([]);
    expect(() => createPlannerSnapshotFetcher({ client, pageLimit: 101 })).toThrow(BootstrapInvariantError);
    expect(() => createPlannerSnapshotFetcher({ client, pageLimit: 0 })).toThrow(BootstrapInvariantError);
    expect(() => createPlannerSnapshotFetcher({ client, pageLimit: 100 })).not.toThrow();
    expect(PLANNER_SNAPSHOT_PAGE_DAYS).toBe(10);
    await expect(createPlannerSnapshotFetcher({ client }).fetchSnapshot({ userId: "nope" })).rejects.toBeInstanceOf(BootstrapInvariantError);
  });

  it("the core is source-agnostic: any adapter's items, key and maximum drive the same policy", async () => {
    const answers = [
      { outcome: "PAGE" as const, streamSequence: 3, items: [{ id: "A" }], nextCursor: "x" },
      { outcome: "PAGE" as const, streamSequence: 3, items: [{ id: "a" }], nextCursor: null },
    ];
    const fetcher = createPagedSnapshotFetcher({ fetchPage: async () => answers.shift()!, itemKey: (i: { id: string }) => i.id, maxPageLimit: 5, itemNoun: "thing" });
    // keys compare case-insensitively (canonical UUID text), exactly as for sessions and days
    expect(await fetcher.fetchSnapshot({ userId: USER })).toMatchObject({ status: "failed", message: "a thing appears on more than one page" });
    expect(() => createPagedSnapshotFetcher({ fetchPage: async () => answers[0], itemKey: () => "k", maxPageLimit: 5, itemNoun: "thing" }, { pageLimit: 6 })).toThrow(BootstrapInvariantError);
  });
});

describe("planner attacher over the real L4 store", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestL4Database();
  });
  afterAll(async () => {
    await db?.close();
  });

  it("attaches the assembled days at the watermark in one transaction and reports the outcome; a store failure is sanitized", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const attacher = createPlannerSnapshotAttacher({ sql: db.sql, projection, sourceName: PLANNER_DAYS_SOURCE_NAME, bootstrapMode: "SNAPSHOT_REQUIRED", retry: { maxAttempts: 1 } });
    const days = [day(1, userId, 2), day(2, userId, 0)];
    const r = await attacher.attachSnapshot({ userId: userId.toUpperCase(), preparationId: PREP, watermark: { stream: userId, streamSequence: 4 }, items: days });
    expect(r).toEqual({ status: "attached", userId, watermark: { stream: userId, streamSequence: 4 }, itemCount: 2, streamState: "LIVE" });
    const rows = await db.sql`SELECT count(*)::int AS n FROM learner_home_planner_tasks WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid`;
    expect(Number(rows[0].n)).toBe(2);
    const cp = await db.sql`SELECT source_name, last_applied_sequence, stream_state FROM projection_checkpoints WHERE projection_name = ${projection.name} AND source_stream = ${userId}`;
    expect(cp.map((c) => [String(c.source_name), Number(c.last_applied_sequence), String(c.stream_state)])).toEqual([[PLANNER_DAYS_SOURCE_NAME, 4, "LIVE"]]);

    // an invalid day is refused by the helper inside the attempt: a typed, sanitized failure, nothing written
    const bad = await attacher.attachSnapshot({ userId, preparationId: PREP, watermark: { stream: userId, streamSequence: 5 }, items: [day(3, randomUUID())] });
    expect(bad).toEqual({ status: "failed", userId, code: "ATTACHMENT_FAILED", message: "L4 attachment failed (InvalidProjectionInputError)" });
  });

  it("maps the generic request onto the helper's `days` (test seam) and passes a FENCED outcome through", async () => {
    const attach = vi.fn<PlannerL4AttachFunction>(async () => ({ outcome: "FENCED" }));
    const attacher = createPlannerSnapshotAttacher({ sql: db.sql, projection: { name: "p", version: 1 }, sourceName: PLANNER_DAYS_SOURCE_NAME, bootstrapMode: "SNAPSHOT_REQUIRED", retry: { maxAttempts: 1 }, attach });
    const days = [day(1)];
    expect(await attacher.attachSnapshot({ userId: USER, preparationId: PREP, watermark: { stream: USER, streamSequence: 2 }, items: days })).toEqual({ status: "fenced", userId: USER });
    expect(attach.mock.calls[0][1]).toEqual({ projection: { name: "p", version: 1 }, sourceName: PLANNER_DAYS_SOURCE_NAME, sourceStream: USER, userId: USER, bootstrapMode: "SNAPSHOT_REQUIRED", watermark: 2, days, retry: { maxAttempts: 1 } });
  });

  it("the planner orchestrator composes the real components: eligibility → baseline → planner pages → one L4 attach", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const pages: PlannerDaySnapshotPageResult[] = [
      { outcome: "PAGE", userId, streamSequence: 6, days: [day(1, userId)], nextCursor: "c1" },
      { outcome: "PAGE", userId, streamSequence: 6, days: [day(2, userId)], nextCursor: null },
    ];
    const client: PlannerSnapshotClient = { fetchPlannerDaySnapshotPage: vi.fn(async () => pages.shift()!) };
    const eligibility = vi.fn<AccountEligibilityPort["check"]>(async () => ({ outcome: "ELIGIBLE" }));
    const orchestrator = createSourceBootstrapOrchestrator({
      preconditions: createPreconditionResolver({ eligibility: { check: eligibility }, baseline: { resolve: async () => ({ outcome: "SUCCESS", preparationId: PREP }) } }),
      fetcher: createPlannerSnapshotFetcher({ client, delay: async () => undefined }),
      attacher: createPlannerSnapshotAttacher({ sql: db.sql, projection, sourceName: PLANNER_DAYS_SOURCE_NAME, bootstrapMode: "SNAPSHOT_REQUIRED", retry: { maxAttempts: 1 } }),
    });
    expect(await orchestrator.bootstrapLearner({ userId })).toEqual({ status: "attached", userId, preparationId: PREP, watermark: { stream: userId, streamSequence: 6 }, itemCount: 2, streamState: "LIVE" });
    expect(client.fetchPlannerDaySnapshotPage).toHaveBeenCalledTimes(2);
    const rows = await db.sql`SELECT to_char(day_date, 'YYYY-MM-DD') AS d FROM learner_home_planner_days WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid ORDER BY day_date`;
    expect(rows.map((r) => String(r.d))).toEqual(["2026-09-01", "2026-09-02"]);

    // an ineligible learner never reaches the Planner owner or L4
    eligibility.mockResolvedValueOnce({ outcome: "NOT_ELIGIBLE" });
    const other = randomUUID();
    expect(await orchestrator.bootstrapLearner({ userId: other })).toEqual({ status: "skipped_ineligible", userId: other, reason: "not_eligible" });
    expect(client.fetchPlannerDaySnapshotPage).toHaveBeenCalledTimes(2);
  });
});
