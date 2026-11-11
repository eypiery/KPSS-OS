/**
 * @fileoverview W4-N — the Analytics SNAPSHOT route (`analytics.getInsightSnapshot` v1,
 * `GET /v1/internal/insights/snapshot`, docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2). Mirrors the Exams W4-M
 * snapshot test.
 *
 * Real HTTP server, the real PostgreSQL repository (embedded PGlite under `npm test`), a realistic multi-workload
 * Stage-1 registry (`ANALYTICS_SERVICE_AUTH_CALLERS_JSON`) and a spy on the snapshot source. Proves: bounded pagination
 * in (`createdAt` DESC, `insightId` ASC) with ONE watermark W on every page, every status included; consistency with
 * the event stream; SNAPSHOT_STALE when the stream moved; INVALID_CURSOR on tampering / another learner's cursor (exact
 * error bodies the read-api client depends on); strict query validation; and that ONLY the allowlisted `read-api`
 * workload is served (authorization precedes validation and reads nothing). Synthetic callers, credentials and
 * learners only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  isInsightSnapshotResponse,
  type CreateInsightInput,
  type InsightChangedEvent,
  type InsightSnapshotRequest,
  type InsightSnapshotResponse,
  type InsightLiveState,
  type InsightStatus,
} from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createTestAnalyticsDatabase, type TestAnalyticsPostgresInstance } from "./test-pg-helper.js";
import { PostgresInsightsRepository } from "../adapters/postgres-insights-repository.js";
import { InMemoryInsightsRepository } from "../adapters/in-memory-insights-repository.js";
import { createAnalyticsApp, type AnalyticsAppInstance } from "../app.js";
import type { IInsightsRepository } from "../domain/types.js";
import { encodeInsightSnapshotCursor } from "../domain/insight-snapshot.js";

const PATH = "/v1/internal/insights/snapshot";
const READ_API = "read-api";
const CRED: Record<string, string> = {
  [READ_API]: "synthetic-w4n-read-api-to-analytics-credential",
  core: "synthetic-w4n-core-to-analytics-credential",
  "ai-api": "synthetic-w4n-ai-to-analytics-credential",
  "read-api-ext": "synthetic-w4n-lookalike-to-analytics-credential",
};
const LEGACY = "synthetic-w4n-legacy-universal-secret";
const TOKEN_A = "w4n-snapshot-jwt-user-a";

const auth = (callerId: string, credential: string) => createServiceAuthHeaders({ callerId, credential });
const own = (callerId: string) => auth(callerId, CRED[callerId]);

let db: TestAnalyticsPostgresInstance;
let repo: PostgresInsightsRepository;
let strictApp: AnalyticsAppInstance;
let legacyApp: AnalyticsAppInstance;
let memoryApp: AnalyticsAppInstance;
let strictBase: string;
let legacyBase: string;
let memoryBase: string;
const USER_A = randomUUID();
const USER_B = randomUUID();
const EMPTY_USER = randomUUID();
const reads: InsightSnapshotRequest[] = [];
/** USER_A's insight ids in the order they were created. */
const createdA: string[] = [];

function appWith(repository: IInsightsRepository, serviceName: string, callersJson: string | undefined): AnalyticsAppInstance {
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN_A, { sub: USER_A, role: "authenticated" });
  return createAnalyticsApp({
    config: { port: 0, environment: "test", serviceName, serviceAuthCallersJson: callersJson, serviceSecret: LEGACY },
    verifier,
    insightsRepository: repository,
  });
}

/** The real repository with a spy on the snapshot read (every request that REACHED the source). */
function spiedRepository(): IInsightsRepository {
  const spy = Object.create(repo) as PostgresInsightsRepository;
  spy.getInsightSnapshot = async (request: InsightSnapshotRequest) => {
    reads.push(request);
    return repo.getInsightSnapshot(request);
  };
  return spy;
}

const STATUSES: InsightStatus[] = ["aktif", "okundu", "cozuldu", "arsiv"];

function insight(n: number, createdAt: string): CreateInsightInput {
  return {
    type: "zayif_konu",
    severity: "uyari",
    title: `Snapshot içgörüsü ${n}`,
    body: `Gövde ${n}`,
    subjectId: "matematik",
    topicId: `konu-${n}`,
    status: STATUSES[n % STATUSES.length],
    ruleKey: "R1",
    dedupeKey: `R1:snapshot:${n}`,
    createdAt,
  };
}

/** 12 insights over 6 days (two per day, one second apart), all four statuses. */
async function seed(userId: string, ids: string[] = []): Promise<string[]> {
  for (let d = 1; d <= 6; d++) {
    for (let k = 0; k < 2; k++) {
      const n = (d - 1) * 2 + k;
      ids.push((await repo.createInsight(userId, insight(n, `2026-02-0${d}T10:00:0${k}.000Z`))).id);
    }
  }
  return ids;
}

beforeAll(async () => {
  db = await createTestAnalyticsDatabase();
  repo = new PostgresInsightsRepository(db.sql);
  await seed(USER_A, createdA);
  await repo.archiveInsight(USER_A, createdA[4]); // seeded `aktif` (4 % 4): a real change
  await seed(USER_B);

  strictApp = appWith(spiedRepository(), "kpss-analytics-w4n-strict", JSON.stringify(CRED));
  strictBase = `http://127.0.0.1:${(await strictApp.server.listen(0)).port}`;
  legacyApp = appWith(spiedRepository(), "kpss-analytics-w4n-legacy", undefined);
  legacyBase = `http://127.0.0.1:${(await legacyApp.server.listen(0)).port}`;
  memoryApp = appWith(new InMemoryInsightsRepository(), "kpss-analytics-w4n-memory", JSON.stringify(CRED));
  memoryBase = `http://127.0.0.1:${(await memoryApp.server.listen(0)).port}`;
});

afterAll(async () => {
  await strictApp?.close();
  await legacyApp?.close();
  await memoryApp?.close();
  await db?.close();
});

const snap = (qs: string, headers: Record<string, string> = own(READ_API), base = strictBase) =>
  fetch(`${base}${PATH}?${qs}`, { headers });

async function page(qs: string): Promise<InsightSnapshotResponse> {
  const res = await snap(qs);
  expect(res.status, qs).toBe(200);
  const body = (await res.json()) as InsightSnapshotResponse;
  expect(isInsightSnapshotResponse(body)).toBe(true);
  return body;
}

async function allPages(userId: string, limit: number): Promise<InsightSnapshotResponse[]> {
  const pages: InsightSnapshotResponse[] = [];
  let cursor: string | null = null;
  do {
    const qs: string = `userId=${userId}&limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const p = await page(qs);
    pages.push(p);
    cursor = p.nextCursor;
  } while (cursor !== null && pages.length < 200);
  return pages;
}

async function errorOf(res: Response): Promise<{ status: number; codes: string[]; error: Record<string, unknown> }> {
  const body = (await res.json()) as { error?: Record<string, unknown> & { details?: Array<{ code?: string }> } };
  const error: Record<string, unknown> = { ...(body.error ?? {}) };
  const codes = (body.error?.details ?? []).map((d) => String(d.code));
  delete error.requestId;
  delete error.timestamp;
  return { status: res.status, codes, error };
}

/**
 * The EXACT typed-failure wire shape the read-api snapshot clients recognise (status + `ServiceError` code + the
 * failure code as an error detail — the W4-L `TYPED_FAILURE_TRANSPORT` discipline).
 */
function expectTypedFailure(
  err: { status: number; error: Record<string, unknown> },
  failure: "SNAPSHOT_STALE" | "INVALID_CURSOR",
  label: string = failure,
): void {
  if (failure === "SNAPSHOT_STALE") {
    expect(err.status, label).toBe(409);
    expect(err.error.code, label).toBe("CONFLICT");
    expect(err.error.details, label).toEqual([{ code: "SNAPSHOT_STALE", message: expect.any(String) }]);
  } else {
    expect(err.status, label).toBe(400);
    expect(err.error.code, label).toBe("BAD_REQUEST");
    expect(err.error.details, label).toEqual([{ field: "cursor", code: "INVALID_CURSOR", message: expect.any(String) }]);
  }
  expect(typeof err.error.message, label).toBe("string");
}

/** Snapshot order written here: createdAt DESC, insightId ASC. */
function inSnapshotOrder(insights: InsightLiveState[]): InsightLiveState[] {
  return [...insights].sort((a, b) =>
    a.createdAt !== b.createdAt ? (a.createdAt < b.createdAt ? 1 : -1) : a.insightId < b.insightId ? -1 : 1,
  );
}

async function eventsOf(userId: string): Promise<InsightChangedEvent[]> {
  const rows = await db.sql<{ envelope: unknown }[]>`SELECT envelope FROM domain_outbox WHERE aggregate_id = ${userId}`;
  return rows
    .map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as InsightChangedEvent)
    .sort((a, b) => a.aggregateVersion - b.aggregateVersion);
}

describe("W4-N snapshot — pagination, ordering, watermark", () => {
  it("pages the learner's 12 insights (every status) in snapshot order with ONE watermark W on every page", async () => {
    const pages = await allPages(USER_A, 5);
    expect(pages.map((p) => p.insights.length)).toEqual([5, 5, 2]);
    expect(pages.map((p) => p.streamSequence)).toEqual([13, 13, 13]); // 12 creates + 1 archive
    expect(pages.every((p) => p.userId === USER_A)).toBe(true);
    expect(pages.at(-1)!.nextCursor).toBeNull();

    const insights = pages.flatMap((p) => p.insights);
    expect(insights).toEqual(inSnapshotOrder(insights));
    // createdAt DESC — the created order is known here, so the expected id order is the reverse
    expect(insights.map((i) => i.insightId)).toEqual([...createdA].reverse());
    expect(insights.find((i) => i.insightId === createdA[4])?.status).toBe("arsiv");
    expect(new Set(insights.map((i) => i.status))).toEqual(new Set(STATUSES));
    expect(insights[0].createdAt).toBe("2026-02-06T10:00:01.000000Z");
    for (const i of insights) expect(i.userId).toBe(USER_A);
  });

  it("the default (and maximum) page is 100 insights; one page holds them all", async () => {
    const p = await page(`userId=${USER_A}`);
    expect(p.insights).toHaveLength(12);
    expect(p.nextCursor).toBeNull();
  });

  it("a learner with no insights is an empty snapshot at W = 0", async () => {
    expect(await page(`userId=${EMPTY_USER}`)).toEqual({ userId: EMPTY_USER, streamSequence: 0, insights: [], nextCursor: null });
  });

  it("a page boundary inside a group of insights with the SAME createdAt continues by insightId (no loss, no repeat)", async () => {
    const user = randomUUID();
    const ids = await seed(user);
    await db.sql`UPDATE insights SET created_at = '2026-07-07 07:07:07.070707+00' WHERE user_id = ${user}::uuid`;
    const pages = await allPages(user, 5);
    expect(pages.map((p) => p.insights.length)).toEqual([5, 5, 2]);
    expect(pages.flatMap((p) => p.insights.map((i) => i.insightId))).toEqual([...ids].sort());
    expect(pages[0].insights[0].createdAt).toBe("2026-07-07T07:07:07.070707Z");
  });

  it("insights whose stored createdAt lies outside 0001–9999 page at the clamped bound, in the same order as their wire value", async () => {
    const user = randomUUID();
    const ids = await seed(user);
    // out-of-band legacy values (PostgreSQL accepts them); the owner rows are left as they are
    await db.sql.unsafe(`UPDATE insights SET created_at = 'infinity' WHERE id IN ('${ids[0]}', '${ids[1]}')`);
    await db.sql.unsafe(`UPDATE insights SET created_at = '12000-01-01 00:00:00+00' WHERE id = '${ids[2]}'`);
    await db.sql.unsafe(`UPDATE insights SET created_at = '0044-03-15 12:00:00+00 BC' WHERE id = '${ids[3]}'`);
    await db.sql.unsafe(`UPDATE insights SET created_at = '-infinity' WHERE id = '${ids[4]}'`);
    const pages = await allPages(user, 2);
    const insights = pages.flatMap((p) => p.insights);
    expect(insights).toHaveLength(12);
    expect(insights).toEqual(inSnapshotOrder(insights));
    const top = [ids[0], ids[1], ids[2]].sort();
    expect(insights.slice(0, 3).map((i) => i.insightId)).toEqual(top);
    expect(insights.slice(0, 3).every((i) => i.createdAt === "9999-12-31T23:59:59.999999Z")).toBe(true);
    expect(insights.slice(-2).map((i) => i.insightId)).toEqual([ids[3], ids[4]].sort());
    expect(insights.slice(-2).every((i) => i.createdAt === "0001-01-01T00:00:00.000000Z")).toBe(true);
    const stored = await db.sql<{ v: string }[]>`SELECT created_at::text AS v FROM insights WHERE id = ${ids[0]}::uuid`;
    expect(stored[0].v).toBe("infinity");
  });

  it("the snapshot at W equals the state obtained by replaying the learner's events 1..W (last event per insight)", async () => {
    const user = randomUUID();
    const ids = await seed(user);
    await repo.markInsightRead(user, ids[0]);
    await repo.archiveInsight(user, ids[1]);
    await repo.reconcileInsights(user, { signals: [insight(40, "2026-03-01T00:00:00.000Z")], evaluatedTopicIds: [] });
    await repo.importBackup(user, {
      insights: (await repo.exportBackup(user)).insights.slice(0, 9).map((i, n) => ({ ...i, title: `Geri yüklenen ${n}` })),
    });

    const events = await eventsOf(user);
    const replayed = new Map<string, InsightLiveState>();
    const tombstoned = new Set<string>();
    for (const e of events) {
      if (e.payload.deleted) {
        replayed.delete(e.payload.insightId);
        tombstoned.add(e.payload.insightId);
      } else {
        replayed.set(e.payload.insightId, e.payload);
        tombstoned.delete(e.payload.insightId);
      }
    }
    const snapshot = await page(`userId=${user}`);
    expect(snapshot.streamSequence).toBe(events.length);
    // §6: replay(1..W) — live states minus tombstones — equals the snapshot at W EXACTLY (no filtering needed)
    expect(snapshot.insights).toEqual(inSnapshotOrder([...replayed.values()]));
    expect(snapshot.insights).toHaveLength(9);
    // the insights the restore removed are no longer in the snapshot and their last event is a tombstone
    expect(tombstoned.size).toBe(4); // 12 seeded + 1 reconciled - 9 written back
    for (const id of tombstoned) expect(snapshot.insights.some((i) => i.insightId === id)).toBe(false);
  });
});

describe("W4-N snapshot — staleness and cursor integrity", () => {
  it("SNAPSHOT_STALE (409) when the learner's stream moved after the first page", async () => {
    const user = randomUUID();
    await seed(user);
    const first = await page(`userId=${user}&limit=5`);
    expect(first.nextCursor).not.toBeNull();

    const active = first.insights.find((i) => i.status === "aktif");
    expect(active).toBeDefined();
    await repo.archiveInsight(user, active!.insightId); // the stream moves to W + 1
    const err = await errorOf(await snap(`userId=${user}&limit=5&cursor=${encodeURIComponent(first.nextCursor!)}`));
    expect(err.codes).toContain("SNAPSHOT_STALE");
    expectTypedFailure(err, "SNAPSHOT_STALE");

    // a fresh snapshot restarts cleanly at the new watermark
    expect((await page(`userId=${user}&limit=5`)).streamSequence).toBe(first.streamSequence + 1);
  });

  it("a write that changes nothing does not invalidate an in-flight snapshot", async () => {
    const user = randomUUID();
    const ids = await seed(user);
    const first = await page(`userId=${user}&limit=5`);
    expect(await repo.archiveInsight(user, randomUUID())).toBe(false); // unknown insight
    const archived = ids[3]; // seeded as `arsiv` (3 % 4)
    expect(await repo.archiveInsight(user, archived)).toBe(true); // already archived: no wire change
    const second = await page(`userId=${user}&limit=5&cursor=${encodeURIComponent(first.nextCursor!)}`);
    expect(second.streamSequence).toBe(first.streamSequence);
    expect(second.insights[0].createdAt <= first.insights.at(-1)!.createdAt).toBe(true);
  });

  it("INVALID_CURSOR (400) on garbage, non-canonical encodings, wrong version / shape and another learner's cursor; a forged W is STALE", async () => {
    const first = await page(`userId=${USER_A}&limit=3`);
    const good = first.nextCursor!;
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o), "utf8").toString("base64url");
    const last = first.insights.at(-1)!;
    const pos = { c: last.createdAt, i: last.insightId };

    const invalid: Array<[string, string, string]> = [
      ["garbage", USER_A, "not-a-real-cursor"],
      ["non-base64url", USER_A, "abc+/=="],
      ["non-canonical padding", USER_A, `${good}=`],
      ["not JSON", USER_A, Buffer.from("{nope", "utf8").toString("base64url")],
      ["wrong version", USER_A, b64({ v: 2, u: USER_A, ...pos, w: 13 })],
      ["extra key", USER_A, b64({ v: 1, u: USER_A, ...pos, w: 13, x: 1 })],
      ["missing key", USER_A, b64({ v: 1, u: USER_A, c: pos.c, w: 13 })],
      ["not a calendar date", USER_A, b64({ v: 1, u: USER_A, ...pos, c: "2026-02-30T10:00:00Z", w: 13 })],
      ["year 0000 timestamp", USER_A, b64({ v: 1, u: USER_A, ...pos, c: "0000-01-01T00:00:00Z", w: 13 })],
      ["offset timestamp", USER_A, b64({ v: 1, u: USER_A, ...pos, c: "2026-02-01T10:00:00+03:00", w: 13 })],
      ["not an insight id", USER_A, b64({ v: 1, u: USER_A, ...pos, i: "insight-1", w: 13 })],
      ["negative W", USER_A, b64({ v: 1, u: USER_A, ...pos, w: -1 })],
      ["another learner's cursor", USER_B, good],
    ];
    for (const [name, userId, cursor] of invalid) {
      const err = await errorOf(await snap(`userId=${userId}&limit=3&cursor=${encodeURIComponent(cursor)}`));
      expect(err.codes, name).toContain("INVALID_CURSOR");
      expectTypedFailure(err, "INVALID_CURSOR", name);
    }

    const forgedW = encodeInsightSnapshotCursor({
      userId: USER_A,
      afterCreatedAt: last.createdAt,
      afterInsightId: last.insightId,
      w: first.streamSequence + 7,
    });
    const stale = await errorOf(await snap(`userId=${USER_A}&limit=3&cursor=${encodeURIComponent(forgedW)}`));
    expect(stale.codes).toContain("SNAPSHOT_STALE");
    expectTypedFailure(stale, "SNAPSHOT_STALE", "forged W");
  });

  it("a forged position only moves the caller's read inside the learner it names", async () => {
    const all = (await page(`userId=${USER_A}`)).insights;
    const at = all[5];
    const forged = encodeInsightSnapshotCursor({ userId: USER_A, afterCreatedAt: at.createdAt, afterInsightId: at.insightId, w: 13 });
    const p = await page(`userId=${USER_A}&limit=100&cursor=${encodeURIComponent(forged)}`);
    expect(p.insights).toEqual(all.slice(6));
  });

  it("strict query validation (400) for the allowed caller — never dressed up as a typed failure", async () => {
    for (const qs of [
      "",
      "userId=not-a-uuid",
      `userId=${USER_A}&limit=0`,
      `userId=${USER_A}&limit=101`,
      `userId=${USER_A}&limit=abc`,
      `userId=${USER_A}&limit=1.5`,
      `userId=${USER_A}&cursor=`,
      `userId=${USER_A}&cursor=${"a".repeat(513)}`,
    ]) {
      const err = await errorOf(await snap(qs));
      expect(err.status, qs).toBe(400);
      expect(err.error.code, qs).toBe("BAD_REQUEST");
      expect(err.codes, qs).not.toContain("INVALID_CURSOR");
      expect(err.codes, qs).not.toContain("SNAPSHOT_STALE");
    }
  });
});

describe("W4-N snapshot — caller authorization (ANALYTICS_SERVICE_AUTH_CALLERS_JSON)", () => {
  function denials(): Array<[string, Record<string, string>]> {
    return [
      ["no credential", {}],
      ["caller id without credential", { "x-service-caller": READ_API }],
      ["credential without caller id", { "x-service-auth": CRED[READ_API] }],
      ["read-api with a wrong credential", auth(READ_API, "synthetic-w4n-never-registered")],
      ["read-api with core's credential (crossed)", auth(READ_API, CRED.core)],
      ["core with its OWN valid credential (authenticated, not allowlisted)", own("core")],
      ["ai-api with its OWN valid credential", own("ai-api")],
      ["a look-alike caller id with its OWN valid credential", own("read-api-ext")],
      ["the legacy universal secret (strict mode)", { "x-service-auth": LEGACY }],
      ["an end-user bearer", { authorization: `Bearer ${TOKEN_A}` }],
      ["a bare x-user-id", { "x-user-id": USER_A }],
    ];
  }

  it("only read-api is served; every other caller gets the SAME 403 as an invalid credential and reads NOTHING", async () => {
    const reference = await errorOf(await snap(`userId=${USER_A}`, auth(READ_API, "synthetic-w4n-never-registered")));
    expect(reference.status).toBe(403);
    const before = reads.length;
    for (const [name, headers] of denials()) {
      for (const qs of [`userId=${USER_A}`, "userId=not-a-uuid", `userId=${USER_A}&cursor=garbage`]) {
        const err = await errorOf(await snap(qs, headers));
        expect(err.status, `${name} :: ${qs}`).toBe(403);
        expect(err.error, name).toEqual(reference.error);
      }
    }
    expect(reads).toHaveLength(before);
  });

  it("Stage 0 (no registry): the legacy universal-secret principal is authenticated but NOT allowlisted", async () => {
    const before = reads.length;
    const stage0: Array<Record<string, string>> = [
      { "x-service-auth": LEGACY },
      { authorization: `Bearer ${LEGACY}` },
      { "x-service-caller": READ_API, "x-service-auth": LEGACY },
    ];
    for (const headers of stage0) {
      expect((await snap(`userId=${USER_A}`, headers, legacyBase)).status).toBe(403);
    }
    expect(reads).toHaveLength(before);
  });

  it("the route exists only where the durable snapshot capability exists (not on the in-memory repository)", async () => {
    expect((await snap(`userId=${USER_A}`, own(READ_API), memoryBase)).status).toBe(404);
  });

  it("the allowed caller is served exactly one source read naming the queried learner", async () => {
    const before = reads.length;
    const p = await page(`userId=${USER_B}&limit=3`);
    expect(p.userId).toBe(USER_B);
    expect(p.insights).toHaveLength(3);
    expect(reads).toHaveLength(before + 1);
    expect(reads.at(-1)).toEqual({ userId: USER_B, limit: 3 });
  });
});
