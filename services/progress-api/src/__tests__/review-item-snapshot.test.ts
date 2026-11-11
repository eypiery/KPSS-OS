/**
 * @fileoverview W4-N — the Progress review-item SOURCE SNAPSHOT (`progress.getReviewItemSnapshot` v1,
 * `GET /v1/internal/progress/review-items/snapshot`; docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1).
 *
 * Proves, through the real HTTP route over the real PostgreSQL repository (PGlite under `npm test`): live items only,
 * keyset order (`nextReviewDate`, then id) with ONE watermark W (the REVIEW-ITEM stream, not the study-session stream)
 * on every page, a pre-stream learner at W = 0, SNAPSHOT_STALE when the stream moved, INVALID_CURSOR on tampering or
 * another learner's cursor, strict query validation, the read-api-only caller policy, and the EXACT typed-failure
 * bodies the read-api client recognises (409 CONFLICT + SNAPSHOT_STALE, 400 BAD_REQUEST + INVALID_CURSOR).
 *
 * Expected items are hand-written fixture objects, never the production row mapper.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  isReviewItemSnapshotResponse,
  type ReviewItemLiveState,
  type ReviewItemSnapshotResponse,
  type SrItemDto,
} from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import { createInMemoryProgressRepositories } from "../adapters/in-memory-progress-repository.js";
import { createProgressApp, type ProgressAppInstance } from "../app.js";
import type { ProgressRepositories } from "../domain/types.js";
import {
  ReviewItemSnapshotInvalidCursorError,
  decodeReviewItemSnapshotCursor,
  encodeReviewItemSnapshotCursor,
} from "../domain/review-item-snapshot.js";

const CALLER = "read-api";
const CRED = "synthetic-w4n-read-api-to-progress-credential";
const PLANNER_CRED = "synthetic-w4n-planner-to-progress-credential";
const LEGACY = "synthetic-w4n-legacy-shared-secret";
const REGISTRY = JSON.stringify({ [CALLER]: CRED, "planner-api": PLANNER_CRED });
const TOKEN = "w4n-snapshot-jwt";

let db: TestPostgresInstance;
let repos: ProgressRepositories;
let app: ProgressAppInstance;
let base: string;

const svc = () => createServiceAuthHeaders({ callerId: CALLER, credential: CRED });
const snap = (qs: string, headers: Record<string, string> = svc()) =>
  fetch(`${base}/v1/internal/progress/review-items/snapshot?${qs}`, { headers });

beforeAll(async () => {
  db = await createTestProgressDatabase();
  repos = createPostgresProgressRepositories(db.sql);
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN, { sub: randomUUID(), email: "w4n@kpss.test", role: "authenticated" });
  app = createProgressApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-progress-w4n-snapshot",
      serviceAuthCallersJson: REGISTRY,
      serviceSecret: LEGACY,
    },
    verifier,
    repositories: repos,
  });
  const { port } = await app.server.listen(0);
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await app?.close();
  await db?.close();
});

function srDto(userId: string, over: Partial<SrItemDto> = {}): SrItemDto {
  return {
    id: randomUUID(),
    userId,
    refType: "konu",
    topicId: "temel-kavramlar",
    wrongAnswerId: null,
    currentStep: 1,
    nextReviewDate: "2026-09-10",
    status: "aktif",
    lapseCount: 0,
    createdAt: "2026-09-01T08:00:00.000Z",
    ...over,
  };
}

function live(userId: string, d: SrItemDto): ReviewItemLiveState {
  return {
    userId,
    reviewItemId: d.id,
    deleted: false,
    refType: d.refType,
    topicId: d.topicId ?? null,
    wrongAnswerId: d.wrongAnswerId ?? null,
    currentStep: d.currentStep,
    nextReviewDate: d.nextReviewDate,
    status: d.status,
    lapseCount: d.lapseCount,
  };
}

async function page(qs: string): Promise<ReviewItemSnapshotResponse> {
  const res = await snap(qs);
  expect(res.status, qs).toBe(200);
  const body = (await res.json()) as ReviewItemSnapshotResponse;
  expect(isReviewItemSnapshotResponse(body), qs).toBe(true);
  return body;
}

async function allPages(userId: string, limit: number): Promise<ReviewItemSnapshotResponse[]> {
  const pages: ReviewItemSnapshotResponse[] = [];
  let cursor: string | null = null;
  do {
    const qs: string = `userId=${userId}&limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const p = await page(qs);
    pages.push(p);
    cursor = p.nextCursor;
  } while (cursor !== null && pages.length < 100);
  return pages;
}

async function errorOf(res: Response): Promise<{ status: number; error: Record<string, unknown> }> {
  const body = (await res.json()) as { error?: Record<string, unknown> };
  const error: Record<string, unknown> = { ...(body.error ?? {}) };
  delete error.requestId;
  delete error.timestamp;
  return { status: res.status, error };
}

/** The EXACT typed-failure wire shape (status + ServiceError code + the failure code as the one error detail). */
function expectTypedFailure(err: { status: number; error: Record<string, unknown> }, failure: "SNAPSHOT_STALE" | "INVALID_CURSOR", label: string = failure): void {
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

describe("W4-N snapshot — live items, order, watermark", () => {
  it("pages live items by (nextReviewDate, id) with ONE watermark W on every page; the union is the learner's items", async () => {
    const u = randomUUID();
    const sameDayIds = [randomUUID(), randomUUID(), randomUUID()].sort();
    const items = [
      srDto(u, { nextReviewDate: "2026-09-12", currentStep: 7, lapseCount: 2 }),
      srDto(u, { id: sameDayIds[2], nextReviewDate: "2026-09-10" }),
      srDto(u, { id: sameDayIds[0], nextReviewDate: "2026-09-10", refType: "yanlis", topicId: null }),
      srDto(u, { nextReviewDate: "2026-09-01", status: "kalici", currentStep: 30 }),
      srDto(u, { id: sameDayIds[1], nextReviewDate: "2026-09-10" }),
    ];
    await repos.backup.importBackup(u, { srItems: items });
    const pages = await allPages(u, 2);
    expect(pages.map((p) => p.reviewItems.length)).toEqual([2, 2, 1]);
    expect(pages.map((p) => p.streamSequence)).toEqual([5, 5, 5]);
    expect(pages.at(-1)!.nextCursor).toBeNull();
    const expectedOrder = [items[3], items[2], items[4], items[1], items[0]];
    expect(pages.flatMap((p) => p.reviewItems)).toEqual(expectedOrder.map((d) => live(u, d)));
  });

  it("an empty learner: W = 0, no items, no cursor; a learner whose items PREDATE the stream snapshots at W = 0", async () => {
    const empty = randomUUID();
    expect(await page(`userId=${empty}`)).toEqual({ userId: empty, streamSequence: 0, reviewItems: [], nextCursor: null });
    const legacy = randomUUID();
    const id = randomUUID();
    await db.sql`
      INSERT INTO sr_items (id, user_id, ref_type, topic_id, current_step, next_review_date, status, lapse_count)
      VALUES (${id}::uuid, ${legacy}::uuid, 'konu', 'paragraf', 3, '2026-09-15', 'aktif', 1)
    `;
    const p = await page(`userId=${legacy}`);
    expect(p.streamSequence).toBe(0);
    expect(p.reviewItems).toEqual([
      { userId: legacy, reviewItemId: id, deleted: false, refType: "konu", topicId: "paragraf", wrongAnswerId: null, currentStep: 3, nextReviewDate: "2026-09-15", status: "aktif", lapseCount: 1 },
    ]);
  });

  it("W is the REVIEW-ITEM stream: study-session writes do not move it", async () => {
    const u = randomUUID();
    await repos.sr.createSrItem(u, { refType: "konu", topicId: "t", nextReviewDate: "2026-09-10" });
    await repos.studySessions.createStudySession(u, { subjectId: "matematik", topicId: "temel-kavramlar", questionCount: 1, correct: 1, wrong: 0, blank: 0, date: "2026-09-08" });
    expect((await page(`userId=${u}`)).streamSequence).toBe(1);
  });

  it("removed items are simply absent (no tombstones in a snapshot); unrepresentable legacy rows are left out", async () => {
    const u = randomUUID();
    const keep = srDto(u, { nextReviewDate: "2026-09-10" });
    await repos.backup.importBackup(u, { srItems: [keep, srDto(u)] });
    await repos.backup.importBackup(u, { srItems: [keep] });
    await db.sql.unsafe(
      `INSERT INTO sr_items (id, user_id, ref_type, current_step, next_review_date, status, lapse_count)
       VALUES ($1::uuid, $2::uuid, 'konu', 1, '10000-01-01'::date, 'aktif', 0),
              ($3::uuid, $2::uuid, 'konu', 1, 'infinity'::date, 'aktif', 0)`,
      [randomUUID(), u, randomUUID()],
    );
    const p = await page(`userId=${u}`);
    expect(p.reviewItems).toEqual([live(u, keep)]);
  });

  it("the page size is bounded 1..200; the maximum is the default", async () => {
    const u = randomUUID();
    await repos.backup.importBackup(u, { srItems: Array.from({ length: 201 }, () => srDto(u)) });
    const p = await page(`userId=${u}`);
    expect(p.reviewItems).toHaveLength(200);
    expect(p.nextCursor).toEqual(expect.any(String));
    const rest = await page(`userId=${u}&cursor=${encodeURIComponent(p.nextCursor!)}`);
    expect(rest.reviewItems).toHaveLength(1);
    expect(rest.nextCursor).toBeNull();
  });
});

describe("W4-N snapshot — staleness and cursors (exact typed-failure bodies)", () => {
  it("SNAPSHOT_STALE (409 CONFLICT) when the review-item stream moved after the first page; a restart is served", async () => {
    const u = randomUUID();
    await repos.backup.importBackup(u, { srItems: [srDto(u), srDto(u)] });
    const first = await page(`userId=${u}&limit=1`);
    await repos.sr.createSrItem(u, { refType: "konu", topicId: "t", nextReviewDate: "2026-09-11" });
    const err = await errorOf(await snap(`userId=${u}&limit=1&cursor=${encodeURIComponent(first.nextCursor!)}`));
    expectTypedFailure(err, "SNAPSHOT_STALE");
    expect((await page(`userId=${u}&limit=1`)).streamSequence).toBe(3);
  });

  it("INVALID_CURSOR (400 BAD_REQUEST) for another learner's cursor, garbage, non-canonical encodings, wrong version / shape and year 0000; a forged W is STALE", async () => {
    const a = randomUUID();
    const b = randomUUID();
    await repos.backup.importBackup(a, { srItems: [srDto(a), srDto(a)] });
    await repos.backup.importBackup(b, { srItems: [srDto(b), srDto(b)] });
    const first = await page(`userId=${a}&limit=1`);
    const enc = (o: unknown) => Buffer.from(JSON.stringify(o), "utf8").toString("base64url");
    const after = randomUUID();
    const bad: Record<string, string> = {
      "another learner": first.nextCursor!,
      garbage: "!!notbase64!!",
      "not json": Buffer.from("nope", "utf8").toString("base64url"),
      "wrong version": enc({ v: 2, u: b, d: "2026-09-10", a: after, w: 2 }),
      "missing date": enc({ v: 1, u: b, a: after, w: 2 }),
      "extra key": enc({ v: 1, u: b, d: "2026-09-10", a: after, w: 2, x: 1 }),
      "bad date": enc({ v: 1, u: b, d: "2026-02-30", a: after, w: 2 }),
      "year 0000": enc({ v: 1, u: b, d: "0000-01-01", a: after, w: 2 }),
      "negative w": enc({ v: 1, u: b, d: "2026-09-10", a: after, w: -1 }),
      "non-canonical": `${encodeReviewItemSnapshotCursor({ userId: b, date: "2026-09-10", after, w: 2 })}=`,
    };
    for (const [name, cursor] of Object.entries(bad)) {
      const err = await errorOf(await snap(`userId=${b}&limit=1&cursor=${encodeURIComponent(cursor)}`));
      expectTypedFailure(err, "INVALID_CURSOR", name);
      expect(JSON.stringify(err), name).not.toContain(a);
    }
    const forged = encodeReviewItemSnapshotCursor({ userId: b, date: "2026-09-10", after, w: 99 });
    expectTypedFailure(await errorOf(await snap(`userId=${b}&limit=1&cursor=${encodeURIComponent(forged)}`)), "SNAPSHOT_STALE", "forged W");
  });

  it("the cursor codec round-trips and is user-bound", () => {
    const u = randomUUID();
    const after = randomUUID();
    const c = encodeReviewItemSnapshotCursor({ userId: u, date: "2026-09-10", after, w: 7 });
    expect(decodeReviewItemSnapshotCursor(c, u.toUpperCase())).toEqual({ date: "2026-09-10", after, w: 7 });
    expect(() => decodeReviewItemSnapshotCursor(c, randomUUID())).toThrow(ReviewItemSnapshotInvalidCursorError);
  });

  it("a malformed REQUEST is a plain 400 (never dressed up as INVALID_CURSOR / SNAPSHOT_STALE)", async () => {
    const u = randomUUID();
    for (const qs of ["", "userId=not-a-uuid", `userId=${u}&limit=0`, `userId=${u}&limit=201`, `userId=${u}&limit=abc`, `userId=${u}&limit=1.5`, `userId=${u}&cursor=`, `userId=${u}&cursor=${"a".repeat(513)}`]) {
      const res = await snap(qs);
      expect(res.status, qs).toBe(400);
      const body = JSON.stringify(await res.json());
      expect(body, qs).not.toMatch(/INVALID_CURSOR|SNAPSHOT_STALE/);
    }
  });
});

describe("W4-N snapshot — caller policy (read-api only) and registration", () => {
  it("refuses no credentials, an end-user JWT, another registered workload and the Stage-0 legacy secret (403)", async () => {
    const u = randomUUID();
    const attempts: Array<Record<string, string>> = [
      {},
      { Authorization: `Bearer ${TOKEN}` },
      createServiceAuthHeaders({ callerId: "planner-api", credential: PLANNER_CRED }),
      createServiceAuthHeaders({ callerId: CALLER, credential: PLANNER_CRED }),
      { "x-service-auth": LEGACY },
      { "x-service-caller": CALLER },
    ];
    for (const headers of attempts) expect((await snap(`userId=${u}`, headers)).status, JSON.stringify(Object.keys(headers))).toBe(403);
  });

  it("authorization runs BEFORE the query is parsed (a denied caller with a bad query still gets 403, not 400)", async () => {
    expect((await snap("userId=not-a-uuid", {})).status).toBe(403);
  });

  it("is not registered where there is no durable source capability (in-memory repositories)", async () => {
    const memApp = createProgressApp({
      config: { port: 0, environment: "test", serviceName: "kpss-progress-w4n-mem", serviceAuthCallersJson: REGISTRY, serviceSecret: LEGACY },
      repositories: createInMemoryProgressRepositories(),
    });
    try {
      const { port } = await memApp.server.listen(0);
      const res = await fetch(`http://127.0.0.1:${port}/v1/internal/progress/review-items/snapshot?userId=${randomUUID()}`, { headers: svc() });
      expect(res.status).toBe(404);
    } finally {
      await memApp.close();
    }
  });
});
