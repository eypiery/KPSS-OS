/**
 * @fileoverview W4-L — the Planner day SNAPSHOT route (`planner.getDaySnapshot` v1,
 * `GET /v1/internal/planner/days/snapshot`, docs/architecture/W4L_PLANNER_SOURCE.md §2.2).
 *
 * Real HTTP server, the real PostgreSQL repository (embedded PGlite under `npm test`), a
 * realistic multi-workload Stage-1 registry (`PLANNER_SERVICE_AUTH_CALLERS_JSON`) and a
 * spy on the snapshot source. Proves: bounded pagination ordered by date with tasks by
 * (sortOrder, taskId) and ONE watermark W on every page; consistency with the event
 * stream; SNAPSHOT_STALE when the stream moved; INVALID_CURSOR on tampering / another
 * learner's cursor; strict query validation; and that ONLY the allowlisted `read-api`
 * workload is served (authorization precedes validation and reads nothing).
 * Synthetic callers, credentials and learners only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  isPlannerDaySnapshotResponse,
  type PlannerDayChangedEvent,
  type PlannerDaySnapshotRequest,
  type PlannerDaySnapshotResponse,
  type PlannerDayState,
} from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createTestPlannerDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import { InMemoryPlannerRepository } from "../adapters/in-memory-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../adapters/providers.js";
import { createPlannerApp, type PlannerAppInstance } from "../app.js";
import { MockPlannerClock } from "../domain/clock.js";
import type { IPlannerRepository } from "../domain/types.js";
import { encodePlannerDaySnapshotCursor } from "../domain/planner-day-snapshot.js";

const PATH = "/v1/internal/planner/days/snapshot";
const READ_API = "read-api";
const CRED: Record<string, string> = {
  [READ_API]: "synthetic-w4l-read-api-to-planner-credential",
  core: "synthetic-w4l-core-to-planner-credential",
  "progress-api": "synthetic-w4l-progress-to-planner-credential",
  "read-api-ext": "synthetic-w4l-lookalike-to-planner-credential",
};
const LEGACY = "synthetic-w4l-legacy-universal-secret";
const TOKEN_A = "w4l-snapshot-jwt-user-a";
const curriculum = new CanonicalPlannerCurriculumProvider();

const auth = (callerId: string, credential: string) => createServiceAuthHeaders({ callerId, credential });
const own = (callerId: string) => auth(callerId, CRED[callerId]);

let db: TestPostgresInstance;
let repo: PostgresPlannerRepository;
let strictApp: PlannerAppInstance;
let legacyApp: PlannerAppInstance;
let memoryApp: PlannerAppInstance;
let strictBase: string;
let legacyBase: string;
let memoryBase: string;
const USER_A = randomUUID();
const USER_B = randomUUID();
const EMPTY_USER = randomUUID();
const reads: PlannerDaySnapshotRequest[] = [];

function appWith(repository: IPlannerRepository, serviceName: string, callersJson: string | undefined): PlannerAppInstance {
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN_A, { sub: USER_A, role: "authenticated" });
  return createPlannerApp({
    config: { port: 0, environment: "test", serviceName, serviceAuthCallersJson: callersJson, serviceSecret: LEGACY },
    verifier,
    repository,
    clock: new MockPlannerClock("2026-07-15"),
    progressProvider: new InMemoryPlannerProgressProvider(),
    settingsProvider: new InMemoryPlannerSettingsProvider(),
    curriculumProvider: curriculum,
  });
}

/** The real repository with a spy on the snapshot read (every request that REACHED the source). */
function spiedRepository(): IPlannerRepository {
  const spy = Object.create(repo) as PostgresPlannerRepository;
  spy.getDaySnapshot = async (request: PlannerDaySnapshotRequest) => {
    reads.push(request);
    return repo.getDaySnapshot(request);
  };
  return spy;
}

beforeAll(async () => {
  db = await createTestPlannerDatabase();
  repo = new PostgresPlannerRepository(db.sql);
  await repo.ensureProvisioned(USER_A, "2026-07-15", curriculum);
  await repo.ensureProvisioned(USER_B, "2026-09-01", curriculum);

  strictApp = appWith(spiedRepository(), "kpss-planner-w4l-strict", JSON.stringify(CRED));
  strictBase = `http://127.0.0.1:${(await strictApp.server.listen(0)).port}`;
  legacyApp = appWith(spiedRepository(), "kpss-planner-w4l-legacy", undefined);
  legacyBase = `http://127.0.0.1:${(await legacyApp.server.listen(0)).port}`;
  memoryApp = appWith(new InMemoryPlannerRepository(), "kpss-planner-w4l-memory", JSON.stringify(CRED));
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

async function page(qs: string): Promise<PlannerDaySnapshotResponse> {
  const res = await snap(qs);
  expect(res.status, qs).toBe(200);
  const body = (await res.json()) as PlannerDaySnapshotResponse;
  expect(isPlannerDaySnapshotResponse(body)).toBe(true);
  return body;
}

async function allPages(userId: string, limit: number): Promise<PlannerDaySnapshotResponse[]> {
  const pages: PlannerDaySnapshotResponse[] = [];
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
 * The EXACT typed-failure wire shape the read-api Planner snapshot client recognises (status + `ServiceError` code +
 * the failure code as an error detail — services/read-api/src/sources/planner-snapshot-client.ts
 * `TYPED_FAILURE_TRANSPORT`): anything else there is an untyped 409 / 400, so this pins it on the producer side.
 */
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

describe("W4-L snapshot — pagination, ordering, watermark", () => {
  it("pages the learner's 82 days by date with ONE watermark W on every page; tasks ordered by (sortOrder, taskId)", async () => {
    const pages = await allPages(USER_A, 30);
    expect(pages.map((p) => p.days.length)).toEqual([30, 30, 22]);
    expect(pages.map((p) => p.streamSequence)).toEqual([82, 82, 82]);
    expect(pages.every((p) => p.userId === USER_A)).toBe(true);
    expect(pages.at(-1)!.nextCursor).toBeNull();

    const days = pages.flatMap((p) => p.days);
    const dates = days.map((d) => d.date);
    expect(dates).toEqual([...dates].sort());
    expect(new Set(dates).size).toBe(82);
    expect(days.reduce((n, d) => n + d.tasks.length, 0)).toBe(399);
    for (const d of days) {
      expect(d.userId).toBe(USER_A);
      const sorted = [...d.tasks].sort((a, b) => a.sortOrder - b.sortOrder || (a.taskId < b.taskId ? -1 : 1));
      expect(d.tasks).toEqual(sorted);
    }
  });

  it("the default (and maximum) page is 100 days; one page holds the whole 82-day program", async () => {
    const p = await page(`userId=${USER_A}`);
    expect(p.days).toHaveLength(82);
    expect(p.nextCursor).toBeNull();
  });

  it("a learner with no planner state is an empty snapshot at W = 0", async () => {
    expect(await page(`userId=${EMPTY_USER}`)).toEqual({ userId: EMPTY_USER, streamSequence: 0, days: [], nextCursor: null });
  });

  it("the snapshot at W equals the state obtained by replaying the learner's events 1..W (last event per day)", async () => {
    const user = randomUUID();
    await repo.ensureProvisioned(user, "2026-07-15", curriculum);
    const day = (await repo.getProgramDay(user, 3))!;
    if (day.tasks[0]) await repo.setTaskStatus(user, day.tasks[0].id, { status: "tamamlandi" });
    await repo.sealDay(user, day.date);

    const rows = await db.sql<{ envelope: unknown }[]>`SELECT envelope FROM domain_outbox WHERE aggregate_id = ${user} AND aggregate_type = 'learner_planner_days' /* W8-P isolation: only the W4-L planner.day.changed stream (facts share aggregate_id) */`;
    const events = rows
      .map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as PlannerDayChangedEvent)
      .sort((a, b) => a.aggregateVersion - b.aggregateVersion);
    const replayed = new Map<string, PlannerDayState>();
    for (const e of events) replayed.set(e.payload.programDayId, e.payload);

    const snapshot = await page(`userId=${user}`);
    expect(snapshot.streamSequence).toBe(events.length);
    expect(snapshot.days).toEqual([...replayed.values()].sort((a, b) => (a.date < b.date ? -1 : 1)));
  });
});

describe("W4-L snapshot — staleness and cursor integrity", () => {
  it("SNAPSHOT_STALE (409) when the learner's stream moved after the first page", async () => {
    const user = randomUUID();
    await repo.ensureProvisioned(user, "2026-07-15", curriculum);
    const first = await page(`userId=${user}&limit=10`);
    expect(first.nextCursor).not.toBeNull();

    await repo.sealDay(user, first.days[0].date); // the stream moves to W + 1
    const res = await snap(`userId=${user}&limit=10&cursor=${encodeURIComponent(first.nextCursor!)}`);
    const err = await errorOf(res);
    expect(err.status).toBe(409);
    expect(err.codes).toContain("SNAPSHOT_STALE");
    expectTypedFailure(err, "SNAPSHOT_STALE");

    // a fresh snapshot restarts cleanly at the new watermark
    expect((await page(`userId=${user}&limit=10`)).streamSequence).toBe(first.streamSequence + 1);
  });

  it("a write that changes nothing does not invalidate an in-flight snapshot", async () => {
    const user = randomUUID();
    await repo.ensureProvisioned(user, "2026-07-15", curriculum);
    const first = await page(`userId=${user}&limit=10`);
    await repo.sealDay(user, "2025-01-01"); // no such day — nothing changes
    const second = await page(`userId=${user}&limit=10&cursor=${encodeURIComponent(first.nextCursor!)}`);
    expect(second.streamSequence).toBe(first.streamSequence);
    expect(second.days[0].date > first.days.at(-1)!.date).toBe(true);
  });

  it("INVALID_CURSOR (400) on garbage, non-canonical encodings, wrong version / shape and another learner's cursor; a forged W is STALE", async () => {
    const first = await page(`userId=${USER_A}&limit=5`);
    const good = first.nextCursor!;
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o), "utf8").toString("base64url");
    const lastDate = first.days.at(-1)!.date;

    const invalid: Array<[string, string, string]> = [
      ["garbage", USER_A, "not-a-real-cursor"],
      ["non-base64url", USER_A, "abc+/=="],
      ["non-canonical padding", USER_A, `${good}=`],
      ["not JSON", USER_A, Buffer.from("{nope", "utf8").toString("base64url")],
      ["wrong version", USER_A, b64({ v: 2, u: USER_A, a: lastDate, w: 82 })],
      ["extra key", USER_A, b64({ v: 1, u: USER_A, a: lastDate, w: 82, x: 1 })],
      ["missing key", USER_A, b64({ v: 1, u: USER_A, a: lastDate })],
      ["not a date", USER_A, b64({ v: 1, u: USER_A, a: "2026-02-30", w: 82 })],
      ["negative W", USER_A, b64({ v: 1, u: USER_A, a: lastDate, w: -1 })],
      ["another learner's cursor", USER_B, good],
    ];
    for (const [name, userId, cursor] of invalid) {
      const err = await errorOf(await snap(`userId=${userId}&limit=5&cursor=${encodeURIComponent(cursor)}`));
      expect(err.status, name).toBe(400);
      expect(err.codes, name).toContain("INVALID_CURSOR");
      expectTypedFailure(err, "INVALID_CURSOR", name);
    }

    const forgedW = encodePlannerDaySnapshotCursor({ userId: USER_A, afterDate: lastDate, w: first.streamSequence + 7 });
    const stale = await errorOf(await snap(`userId=${USER_A}&limit=5&cursor=${encodeURIComponent(forgedW)}`));
    expect(stale.status).toBe(409);
    expect(stale.codes).toContain("SNAPSHOT_STALE");
    expectTypedFailure(stale, "SNAPSHOT_STALE", "forged W");
  });

  it("a forged position only moves the caller's read inside the learner it names", async () => {
    const all = (await page(`userId=${USER_A}`)).days;
    const forged = encodePlannerDaySnapshotCursor({ userId: USER_A, afterDate: all[49].date, w: 82 });
    const p = await page(`userId=${USER_A}&limit=100&cursor=${encodeURIComponent(forged)}`);
    expect(p.days).toEqual(all.slice(50));
  });

  it("strict query validation (400) for the allowed caller", async () => {
    for (const qs of ["", "userId=not-a-uuid", `userId=${USER_A}&limit=0`, `userId=${USER_A}&limit=101`, `userId=${USER_A}&limit=abc`, `userId=${USER_A}&limit=1.5`, `userId=${USER_A}&cursor=`, `userId=${USER_A}&cursor=${"a".repeat(513)}`]) {
      const err = await errorOf(await snap(qs));
      expect(err.status, qs).toBe(400);
      expect(err.error.code, qs).toBe("BAD_REQUEST");
      // a malformed REQUEST is never dressed up as the typed INVALID_CURSOR (the client would treat it as a reset signal)
      expect(err.codes, qs).not.toContain("INVALID_CURSOR");
      expect(err.codes, qs).not.toContain("SNAPSHOT_STALE");
    }
  });
});

describe("W4-L snapshot — caller authorization (PLANNER_SERVICE_AUTH_CALLERS_JSON)", () => {
  function denials(): Array<[string, Record<string, string>]> {
    return [
      ["no credential", {}],
      ["caller id without credential", { "x-service-caller": READ_API }],
      ["credential without caller id", { "x-service-auth": CRED[READ_API] }],
      ["read-api with a wrong credential", auth(READ_API, "synthetic-w4l-never-registered")],
      ["read-api with core's credential (crossed)", auth(READ_API, CRED.core)],
      ["core with its OWN valid credential (authenticated, not allowlisted)", own("core")],
      ["progress-api with its OWN valid credential", own("progress-api")],
      ["a look-alike caller id with its OWN valid credential", own("read-api-ext")],
      ["the legacy universal secret (strict mode)", { "x-service-auth": LEGACY }],
      ["an end-user bearer", { authorization: `Bearer ${TOKEN_A}` }],
      ["a bare x-user-id", { "x-user-id": USER_A }],
    ];
  }

  it("only read-api is served; every other caller gets the SAME 403 as an invalid credential and reads NOTHING", async () => {
    const reference = await errorOf(await snap(`userId=${USER_A}`, auth(READ_API, "synthetic-w4l-never-registered")));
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
    expect(reads).toHaveLength(before + 1);
    expect(reads.at(-1)).toEqual({ userId: USER_B, limit: 3 });
  });
});
