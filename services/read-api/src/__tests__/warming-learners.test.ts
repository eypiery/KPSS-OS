/**
 * W4-K — listWarmingLearners against the real L4 schema (embedded PGlite or the live lane): every predicate, the
 * oldest-first order, the limit and the exclusion list. Plus the runtime wiring helpers of the composition root.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listWarmingLearners, MAX_WARMING_BATCH } from "../runtime/warming-learners.js";
import { runnerOptionsFor, type ReadApiRuntime } from "../runtime/composition.js";
import { createReadApiDbClient } from "../db/client.js";
import { createTestL4Database, type TestDb } from "./test-db.js";

const PROJECTION = { name: `w4k_warming_${randomUUID().slice(0, 8)}`, version: 1 };
const SOURCE = "w4k.test_source";

let db: TestDb;

async function checkpoint(row: {
  userId: string | null;
  state?: "WARMING" | "LIVE" | "GAP" | "QUARANTINED";
  baselineAttached?: boolean;
  projection?: { name: string; version: number };
  source?: string;
  updatedAt: string;
}): Promise<void> {
  const projection = row.projection ?? PROJECTION;
  const state = row.state ?? "WARMING";
  const attached = row.baselineAttached ?? state !== "WARMING";
  await db.sql`
    INSERT INTO projection_checkpoints (projection_name, projection_version, source_name, source_stream, user_id, bootstrap_mode,
                                        baseline_attached, stream_state, updated_at)
    VALUES (${projection.name}, ${projection.version}, ${row.source ?? SOURCE}, ${row.userId ?? randomUUID()}, ${row.userId}::uuid,
            'SNAPSHOT_REQUIRED', ${attached}, ${state}, ${row.updatedAt}::timestamptz)
  `;
}

const [U1, U2, U3, U4] = Array.from({ length: 4 }, () => randomUUID());

beforeAll(async () => {
  db = await createTestL4Database();
  // matching rows, oldest first: U1 (t1) < U2 (t2) < U3 (t3) < U4 (t4)
  await checkpoint({ userId: U3, updatedAt: "2026-01-03T00:00:00Z" });
  await checkpoint({ userId: U1, updatedAt: "2026-01-01T00:00:00Z" });
  await checkpoint({ userId: U4, updatedAt: "2026-01-04T00:00:00Z" });
  await checkpoint({ userId: U2, updatedAt: "2026-01-02T00:00:00Z" });
  // non-matching rows, each failing exactly one predicate (all older than every match, so ORDER BY cannot hide them)
  await checkpoint({ userId: randomUUID(), state: "LIVE", updatedAt: "2025-01-01T00:00:00Z" });
  await checkpoint({ userId: randomUUID(), state: "GAP", updatedAt: "2025-01-01T00:00:00Z" });
  await checkpoint({ userId: randomUUID(), state: "QUARANTINED", updatedAt: "2025-01-01T00:00:00Z" });
  await checkpoint({ userId: randomUUID(), projection: { name: PROJECTION.name, version: 2 }, updatedAt: "2025-01-01T00:00:00Z" });
  await checkpoint({ userId: randomUUID(), projection: { name: `${PROJECTION.name}_other`, version: 1 }, updatedAt: "2025-01-01T00:00:00Z" });
  await checkpoint({ userId: randomUUID(), source: "w4k.other_source", updatedAt: "2025-01-01T00:00:00Z" });
  await checkpoint({ userId: null, updatedAt: "2025-01-01T00:00:00Z" });
});

afterAll(async () => {
  await db?.close();
});

const query = (limit: number, excludeUserIds?: string[]) => listWarmingLearners(db.sql, { projection: PROJECTION, sourceName: SOURCE, limit, ...(excludeUserIds ? { excludeUserIds } : {}) });

describe("listWarmingLearners", () => {
  it("returns exactly the WARMING, baseline-less, learner-owned rows of this projection version and source, oldest first", async () => {
    expect(await query(50)).toEqual([U1, U2, U3, U4]);
  });

  it("honours the limit (the oldest come first)", async () => {
    expect(await query(2)).toEqual([U1, U2]);
  });

  it("skips excluded learners — case-insensitively — so the ones behind them surface", async () => {
    expect(await query(2, [U1.toUpperCase(), U2])).toEqual([U3, U4]);
    expect(await query(50, ["not-a-uuid"])).toEqual([U1, U2, U3, U4]);
  });

  it("rejects an out-of-range limit", async () => {
    for (const limit of [0, -1, 1.5, MAX_WARMING_BATCH + 1]) await expect(query(limit)).rejects.toBeInstanceOf(RangeError);
  });
});

describe("composition wiring", () => {
  it("runnerOptionsFor hands every runtime duty, EVERY source's bootstrap target and the stats hook to the runner", async () => {
    const calls: string[] = [];
    const targetOf = (source: string) => ({
      source,
      listWarmingLearners: async (limit: number, exclude: readonly string[]) => (calls.push(`${source}:list:${limit}:${exclude.length}`), []),
      bootstrapLearner: async (userId: string) => (calls.push(`${source}:boot:${userId}`), { status: "skipped_no_baseline" as const, userId }),
    });
    const runtime = {
      consume: async () => (calls.push("consume"), { fetched: 0, acked: 0, byOutcome: {} }),
      bootstrapTargets: [
        targetOf("progress.study_sessions"),
        targetOf("planner.days"),
        targetOf("assessment.exams"),
        targetOf("progress.review_items"),
        targetOf("analytics.insights"),
      ],
      projectionStats: async () => (calls.push("stats"), {}),
    } as unknown as ReadApiRuntime;
    const signal = new AbortController().signal;
    const logger = { info() {}, warn() {}, error() {} };
    const o = runnerOptionsFor(runtime, signal, logger);
    expect(o.signal).toBe(signal);
    expect(o.logger).toBe(logger);
    expect(o.bootstrapTargets.map((t) => t.source)).toEqual(["progress.study_sessions", "planner.days", "assessment.exams", "progress.review_items", "analytics.insights"]);
    await o.consume();
    for (const t of o.bootstrapTargets) {
      await t.listWarmingLearners(7, [U1]);
      await t.bootstrapLearner(U2);
    }
    await o.projectionStats?.();
    expect(calls).toEqual([
      "consume",
      "progress.study_sessions:list:7:1",
      `progress.study_sessions:boot:${U2}`,
      "planner.days:list:7:1",
      `planner.days:boot:${U2}`,
      "assessment.exams:list:7:1",
      `assessment.exams:boot:${U2}`,
      "progress.review_items:list:7:1",
      `progress.review_items:boot:${U2}`,
      "analytics.insights:list:7:1",
      `analytics.insights:boot:${U2}`,
      "stats",
    ]);
  });

  it("the runtime pools refuse an invalid worker-safety timeout instead of silently ignoring it", () => {
    expect(() => createReadApiDbClient("postgres://localhost:5432/x", { statementTimeoutMs: 0 })).toThrow(/statement_timeout/);
    expect(() => createReadApiDbClient("postgres://localhost:5432/x", { lockTimeoutMs: 1.5 })).toThrow(/lock_timeout/);
  });
});
