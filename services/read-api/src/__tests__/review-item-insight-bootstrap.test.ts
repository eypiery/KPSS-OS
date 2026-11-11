/**
 * W4-N — the review-item and insight sides of the historical bootstrap: each adapter of the ONE paged-snapshot core (scripted
 * client), each attacher over the real L4 schema (embedded PGlite) and the per-source orchestrator composed with the REAL
 * components for each source. The core's policy itself is pinned by the Progress / Planner suites; here it is proven to apply
 * identically through the two new adapters.
 */

import { randomUUID } from "node:crypto";
import type { InsightLiveState, ReviewItemLiveState } from "@kpss/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  BootstrapInvariantError,
  INSIGHTS_SNAPSHOT_PAGE_INSIGHTS,
  REVIEW_ITEM_SNAPSHOT_PAGE_ITEMS,
  createInsightsSnapshotAttacher,
  createInsightsSnapshotFetcher,
  createPreconditionResolver,
  createReviewItemSnapshotAttacher,
  createReviewItemSnapshotFetcher,
  createSourceBootstrapOrchestrator,
  type AccountEligibilityPort,
  type InsightsL4AttachFunction,
  type ReviewItemL4AttachFunction,
} from "../bootstrap/index.js";
import { ANALYTICS_INSIGHTS_SOURCE_NAME } from "../projection/analytics-insights-source.js";
import { PROGRESS_REVIEW_ITEMS_SOURCE_NAME } from "../projection/progress-review-items-source.js";
import type { InsightsSnapshotClient, InsightsSnapshotPageRequest, InsightsSnapshotPageResult } from "../sources/insights-snapshot-client.js";
import type { ReviewItemSnapshotClient, ReviewItemSnapshotPageRequest, ReviewItemSnapshotPageResult } from "../sources/review-item-snapshot-client.js";
import { createTestL4Database, type TestDb } from "./test-db.js";
import { uniqueProjection } from "./test-support.js";

const USER = "00000000-0000-4000-8000-0000000f1001";
const PREP = "00000000-0000-4000-8000-0000000f1002";
const hex = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

/** Review item n: later n = later due date, so ascending n is the contract's snapshot order. */
function item(n: number, userId = USER): ReviewItemLiveState {
  return {
    userId,
    reviewItemId: hex(0x800 + n),
    deleted: false,
    refType: "yanlis",
    topicId: null,
    wrongAnswerId: hex(0x900 + n),
    currentStep: 7,
    nextReviewDate: `2026-09-${String(n).padStart(2, "0")}`,
    status: "aktif",
    lapseCount: 0,
  };
}

/** Insight n: later n = earlier createdAt, so ascending n is the contract's snapshot order. */
function insight(n: number, userId = USER): InsightLiveState {
  return {
    userId,
    insightId: hex(0xa00 + n),
    deleted: false,
    type: "dusus_trendi",
    severity: "bilgi",
    status: "okundu",
    title: `Başlık ${n}`,
    body: "Gövde",
    subjectId: "turkce",
    topicId: null,
    createdAt: `2026-09-${String(30 - n).padStart(2, "0")}T12:00:00Z`,
  };
}

const reviewPage = (seq: number, ns: number[], nextCursor: string | null): ReviewItemSnapshotPageResult => ({
  outcome: "PAGE",
  userId: USER,
  streamSequence: seq,
  reviewItems: ns.map((n) => item(n)),
  nextCursor,
});
const insightPage = (seq: number, ns: number[], nextCursor: string | null): InsightsSnapshotPageResult => ({
  outcome: "PAGE",
  userId: USER,
  streamSequence: seq,
  insights: ns.map((n) => insight(n)),
  nextCursor,
});

function scriptedReview(results: ReviewItemSnapshotPageResult[]) {
  const calls: ReviewItemSnapshotPageRequest[] = [];
  const client: ReviewItemSnapshotClient = {
    async fetchReviewItemSnapshotPage(request) {
      calls.push(request);
      const next = results.shift();
      if (!next) throw new Error("script exhausted");
      return next;
    },
  };
  return { client, calls };
}

function scriptedInsights(results: InsightsSnapshotPageResult[]) {
  const calls: InsightsSnapshotPageRequest[] = [];
  const client: InsightsSnapshotClient = {
    async fetchInsightSnapshotPage(request) {
      calls.push(request);
      const next = results.shift();
      if (!next) throw new Error("script exhausted");
      return next;
    },
  };
  return { client, calls };
}

describe("review-item and insight adapters of the paged-snapshot core", () => {
  it("each follows the opaque cursor to the end and assembles every item at one watermark", async () => {
    const r = scriptedReview([reviewPage(7, [1, 2], "c1"), reviewPage(7, [3], null)]);
    const rr = await createReviewItemSnapshotFetcher({ client: r.client, pageLimit: 2, delay: async () => undefined }).fetchSnapshot({ userId: USER.toUpperCase(), context: { requestId: "r1" } });
    expect(rr).toMatchObject({ status: "complete", userId: USER, attempts: 1, watermark: { stream: USER, streamSequence: 7 } });
    if (rr.status !== "complete") throw new Error("unreachable");
    expect(rr.items.map((i) => i.nextReviewDate)).toEqual(["2026-09-01", "2026-09-02", "2026-09-03"]);
    expect(r.calls.map((c) => c.cursor)).toEqual([undefined, "c1"]);
    expect(r.calls.every((c) => c.userId === USER && c.limit === 2 && c.context?.requestId === "r1")).toBe(true);

    const i = scriptedInsights([insightPage(3, [1], "k1"), insightPage(3, [2, 3], null)]);
    const ir = await createInsightsSnapshotFetcher({ client: i.client, pageLimit: 2, delay: async () => undefined }).fetchSnapshot({ userId: USER });
    expect(ir).toMatchObject({ status: "complete", userId: USER, watermark: { stream: USER, streamSequence: 3 } });
    if (ir.status !== "complete") throw new Error("unreachable");
    expect(ir.items.map((x) => x.title)).toEqual(["Başlık 1", "Başlık 2", "Başlık 3"]);
    expect(i.calls.map((c) => c.cursor)).toEqual([undefined, "k1"]);
  });

  it("without tuning: 200 review items per page (the contract maximum) and 50 insights per page, on EVERY page", async () => {
    const r = scriptedReview([reviewPage(4, [1], "c1"), reviewPage(4, [2], null)]);
    await createReviewItemSnapshotFetcher({ client: r.client, delay: async () => undefined }).fetchSnapshot({ userId: USER });
    expect(r.calls.map((c) => c.limit)).toEqual([200, 200]);
    expect(REVIEW_ITEM_SNAPSHOT_PAGE_ITEMS).toBe(200);
    const i = scriptedInsights([insightPage(4, [1], "c1"), insightPage(4, [2], null)]);
    await createInsightsSnapshotFetcher({ client: i.client, delay: async () => undefined }).fetchSnapshot({ userId: USER });
    expect(i.calls.map((c) => c.limit)).toEqual([50, 50]);
    expect(INSIGHTS_SNAPSHOT_PAGE_INSIGHTS).toBe(50);
  });

  it("applies the core's policy unchanged: drift restarts from page one, the owner's stale signal backs off, exhaustion is SNAPSHOT_WATERMARK_DRIFT", async () => {
    const drift = scriptedReview([reviewPage(5, [1], "c1"), reviewPage(6, [2], null), reviewPage(6, [1], "d1"), reviewPage(6, [2], null)]);
    expect(await createReviewItemSnapshotFetcher({ client: drift.client, delay: async () => undefined }).fetchSnapshot({ userId: USER })).toMatchObject({
      status: "complete",
      attempts: 2,
      watermark: { streamSequence: 6 },
    });
    expect(drift.calls.map((c) => c.cursor)).toEqual([undefined, "c1", undefined, "d1"]);

    const delays: number[] = [];
    const stale = scriptedInsights([{ outcome: "SNAPSHOT_STALE" }, { outcome: "SNAPSHOT_STALE" }, { outcome: "SNAPSHOT_STALE" }]);
    const r = await createInsightsSnapshotFetcher({ client: stale.client, maxStaleRestarts: 2, staleBackoffMs: 10, delay: async (ms) => void delays.push(ms) }).fetchSnapshot({ userId: USER });
    expect(r).toMatchObject({ status: "failed", code: "SNAPSHOT_WATERMARK_DRIFT" });
    expect(delays).toEqual([10, 20]);
  });

  it("every other client outcome is terminal (no retry); an item on two pages fails with the source's own noun", async () => {
    const terminal = [{ outcome: "INVALID_CURSOR" }, { outcome: "AUTH_CONFIG_FAILURE", status: 403 }, { outcome: "INVALID_RESPONSE", reason: "order_violation" }, { outcome: "UNAVAILABLE", reason: "timeout", attempts: 3 }] as const;
    for (const outcome of terminal) {
      const r = scriptedReview([outcome]);
      expect(await createReviewItemSnapshotFetcher({ client: r.client }).fetchSnapshot({ userId: USER })).toEqual({ status: "failed", userId: USER, code: "SNAPSHOT_UNAVAILABLE", message: `snapshot page unavailable: ${outcome.outcome}` });
      expect(r.calls).toHaveLength(1);
      const i = scriptedInsights([outcome]);
      expect(await createInsightsSnapshotFetcher({ client: i.client }).fetchSnapshot({ userId: USER })).toEqual({ status: "failed", userId: USER, code: "SNAPSHOT_UNAVAILABLE", message: `snapshot page unavailable: ${outcome.outcome}` });
      expect(i.calls).toHaveLength(1);
    }
    expect(await createReviewItemSnapshotFetcher({ client: scriptedReview([reviewPage(1, [1], "a"), reviewPage(1, [1], null)]).client }).fetchSnapshot({ userId: USER })).toEqual({
      status: "failed",
      userId: USER,
      code: "SNAPSHOT_UNAVAILABLE",
      message: "a review item appears on more than one page",
    });
    expect(await createInsightsSnapshotFetcher({ client: scriptedInsights([insightPage(1, [1], "a"), insightPage(1, [1], null)]).client }).fetchSnapshot({ userId: USER })).toEqual({
      status: "failed",
      userId: USER,
      code: "SNAPSHOT_UNAVAILABLE",
      message: "a learner insight appears on more than one page",
    });
  });

  it("bounds pageLimit by each contract (review items 1–200, insights 1–100) and refuses a non-UUID learner", async () => {
    const r = scriptedReview([]).client;
    expect(() => createReviewItemSnapshotFetcher({ client: r, pageLimit: 201 })).toThrow(BootstrapInvariantError);
    expect(() => createReviewItemSnapshotFetcher({ client: r, pageLimit: 0 })).toThrow(BootstrapInvariantError);
    expect(() => createReviewItemSnapshotFetcher({ client: r, pageLimit: 200 })).not.toThrow();
    await expect(createReviewItemSnapshotFetcher({ client: r }).fetchSnapshot({ userId: "nope" })).rejects.toBeInstanceOf(BootstrapInvariantError);
    const i = scriptedInsights([]).client;
    expect(() => createInsightsSnapshotFetcher({ client: i, pageLimit: 101 })).toThrow(BootstrapInvariantError);
    expect(() => createInsightsSnapshotFetcher({ client: i, pageLimit: 100 })).not.toThrow();
    await expect(createInsightsSnapshotFetcher({ client: i }).fetchSnapshot({ userId: "nope" })).rejects.toBeInstanceOf(BootstrapInvariantError);
  });
});

describe("review-item and insight attachers / orchestrators over the real L4 store", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestL4Database();
  });
  afterAll(async () => {
    await db?.close();
  });

  it("each attaches the assembled items at the watermark in one transaction and reports the outcome; a store failure is sanitized", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const reviews = createReviewItemSnapshotAttacher({ sql: db.sql, projection, sourceName: PROGRESS_REVIEW_ITEMS_SOURCE_NAME, bootstrapMode: "SNAPSHOT_REQUIRED", retry: { maxAttempts: 1 } });
    const insights = createInsightsSnapshotAttacher({ sql: db.sql, projection, sourceName: ANALYTICS_INSIGHTS_SOURCE_NAME, bootstrapMode: "SNAPSHOT_REQUIRED", retry: { maxAttempts: 1 } });
    expect(await reviews.attachSnapshot({ userId: userId.toUpperCase(), preparationId: PREP, watermark: { stream: userId, streamSequence: 4 }, items: [item(1, userId), item(2, userId)] })).toEqual({
      status: "attached",
      userId,
      watermark: { stream: userId, streamSequence: 4 },
      itemCount: 2,
      streamState: "LIVE",
    });
    expect(await insights.attachSnapshot({ userId, preparationId: PREP, watermark: { stream: userId, streamSequence: 9 }, items: [insight(1, userId)] })).toEqual({
      status: "attached",
      userId,
      watermark: { stream: userId, streamSequence: 9 },
      itemCount: 1,
      streamState: "LIVE",
    });
    const counts = await db.sql`
      SELECT (SELECT count(*)::int FROM learner_home_review_items WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid) AS r,
             (SELECT count(*)::int FROM learner_home_insights WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid) AS i
    `;
    expect([Number(counts[0].r), Number(counts[0].i)]).toEqual([2, 1]);
    // one checkpoint PER SOURCE for the same learner stream id: the two streams are independent
    const cp = await db.sql`SELECT source_name, last_applied_sequence, stream_state FROM projection_checkpoints WHERE projection_name = ${projection.name} AND source_stream = ${userId} ORDER BY source_name`;
    expect(cp.map((c) => [String(c.source_name), Number(c.last_applied_sequence), String(c.stream_state)])).toEqual([
      [ANALYTICS_INSIGHTS_SOURCE_NAME, 9, "LIVE"],
      [PROGRESS_REVIEW_ITEMS_SOURCE_NAME, 4, "LIVE"],
    ]);

    const bad = await reviews.attachSnapshot({ userId, preparationId: PREP, watermark: { stream: userId, streamSequence: 5 }, items: [item(3, randomUUID())] });
    expect(bad).toEqual({ status: "failed", userId, code: "ATTACHMENT_FAILED", message: "L4 attachment failed (InvalidProjectionInputError)" });
    const badInsight = await insights.attachSnapshot({ userId, preparationId: PREP, watermark: { stream: userId, streamSequence: 10 }, items: [insight(3, randomUUID())] });
    expect(badInsight).toEqual({ status: "failed", userId, code: "ATTACHMENT_FAILED", message: "L4 attachment failed (InvalidProjectionInputError)" });
  });

  it("each maps the generic request onto its helper's field (`reviewItems` / `insights`, test seam) and passes a FENCED outcome through", async () => {
    const attachReviews = vi.fn<ReviewItemL4AttachFunction>(async () => ({ outcome: "FENCED" }));
    const reviews = createReviewItemSnapshotAttacher({
      sql: db.sql,
      projection: { name: "p", version: 1 },
      sourceName: PROGRESS_REVIEW_ITEMS_SOURCE_NAME,
      bootstrapMode: "SNAPSHOT_REQUIRED",
      retry: { maxAttempts: 1 },
      attach: attachReviews,
    });
    const items = [item(1)];
    expect(await reviews.attachSnapshot({ userId: USER, preparationId: PREP, watermark: { stream: USER, streamSequence: 2 }, items })).toEqual({ status: "fenced", userId: USER });
    expect(attachReviews.mock.calls[0][1]).toEqual({
      projection: { name: "p", version: 1 },
      sourceName: PROGRESS_REVIEW_ITEMS_SOURCE_NAME,
      sourceStream: USER,
      userId: USER,
      bootstrapMode: "SNAPSHOT_REQUIRED",
      watermark: 2,
      reviewItems: items,
      retry: { maxAttempts: 1 },
    });

    const attachInsights = vi.fn<InsightsL4AttachFunction>(async () => ({ outcome: "FENCED" }));
    const insights = createInsightsSnapshotAttacher({
      sql: db.sql,
      projection: { name: "p", version: 1 },
      sourceName: ANALYTICS_INSIGHTS_SOURCE_NAME,
      bootstrapMode: "SNAPSHOT_REQUIRED",
      retry: { maxAttempts: 1 },
      attach: attachInsights,
    });
    const list = [insight(1)];
    expect(await insights.attachSnapshot({ userId: USER, preparationId: PREP, watermark: { stream: USER, streamSequence: 3 }, items: list })).toEqual({ status: "fenced", userId: USER });
    expect(attachInsights.mock.calls[0][1]).toEqual({
      projection: { name: "p", version: 1 },
      sourceName: ANALYTICS_INSIGHTS_SOURCE_NAME,
      sourceStream: USER,
      userId: USER,
      bootstrapMode: "SNAPSHOT_REQUIRED",
      watermark: 3,
      insights: list,
      retry: { maxAttempts: 1 },
    });
  });

  it("each orchestrator composes the real components: eligibility → baseline → pages → one L4 attach; an ineligible learner reaches neither owner", async () => {
    const projection = uniqueProjection();
    const userId = randomUUID();
    const eligibility = vi.fn<AccountEligibilityPort["check"]>(async () => ({ outcome: "ELIGIBLE" }));
    const preconditions = createPreconditionResolver({ eligibility: { check: eligibility }, baseline: { resolve: async () => ({ outcome: "SUCCESS", preparationId: PREP }) } });

    const reviewPages: ReviewItemSnapshotPageResult[] = [
      { outcome: "PAGE", userId, streamSequence: 6, reviewItems: [item(1, userId)], nextCursor: "c1" },
      { outcome: "PAGE", userId, streamSequence: 6, reviewItems: [item(2, userId)], nextCursor: null },
    ];
    const reviewClient: ReviewItemSnapshotClient = { fetchReviewItemSnapshotPage: vi.fn(async () => reviewPages.shift()!) };
    const reviewOrchestrator = createSourceBootstrapOrchestrator({
      preconditions,
      fetcher: createReviewItemSnapshotFetcher({ client: reviewClient, delay: async () => undefined }),
      attacher: createReviewItemSnapshotAttacher({ sql: db.sql, projection, sourceName: PROGRESS_REVIEW_ITEMS_SOURCE_NAME, bootstrapMode: "SNAPSHOT_REQUIRED", retry: { maxAttempts: 1 } }),
    });
    expect(await reviewOrchestrator.bootstrapLearner({ userId })).toEqual({ status: "attached", userId, preparationId: PREP, watermark: { stream: userId, streamSequence: 6 }, itemCount: 2, streamState: "LIVE" });

    const insightPages: InsightsSnapshotPageResult[] = [{ outcome: "PAGE", userId, streamSequence: 2, insights: [insight(1, userId), insight(2, userId)], nextCursor: null }];
    const insightClient: InsightsSnapshotClient = { fetchInsightSnapshotPage: vi.fn(async () => insightPages.shift()!) };
    const insightOrchestrator = createSourceBootstrapOrchestrator({
      preconditions,
      fetcher: createInsightsSnapshotFetcher({ client: insightClient, delay: async () => undefined }),
      attacher: createInsightsSnapshotAttacher({ sql: db.sql, projection, sourceName: ANALYTICS_INSIGHTS_SOURCE_NAME, bootstrapMode: "SNAPSHOT_REQUIRED", retry: { maxAttempts: 1 } }),
    });
    expect(await insightOrchestrator.bootstrapLearner({ userId })).toEqual({ status: "attached", userId, preparationId: PREP, watermark: { stream: userId, streamSequence: 2 }, itemCount: 2, streamState: "LIVE" });

    const due = await db.sql`SELECT to_char(next_review_date, 'YYYY-MM-DD') AS d FROM learner_home_review_items WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid ORDER BY next_review_date`;
    expect(due.map((r) => String(r.d))).toEqual(["2026-09-01", "2026-09-02"]);
    const strip = await db.sql`SELECT title FROM learner_home_insights WHERE projection_version = ${projection.version} AND user_id = ${userId}::uuid ORDER BY insight_created_at DESC`;
    expect(strip.map((r) => String(r.title))).toEqual(["Başlık 1", "Başlık 2"]);

    eligibility.mockResolvedValue({ outcome: "NOT_ELIGIBLE" });
    const other = randomUUID();
    expect(await reviewOrchestrator.bootstrapLearner({ userId: other })).toEqual({ status: "skipped_ineligible", userId: other, reason: "not_eligible" });
    expect(await insightOrchestrator.bootstrapLearner({ userId: other })).toEqual({ status: "skipped_ineligible", userId: other, reason: "not_eligible" });
    expect(reviewClient.fetchReviewItemSnapshotPage).toHaveBeenCalledTimes(2);
    expect(insightClient.fetchInsightSnapshotPage).toHaveBeenCalledTimes(1);
  });
});
