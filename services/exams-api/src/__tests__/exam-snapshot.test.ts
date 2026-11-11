/**
 * @fileoverview W4-M — the Exams SNAPSHOT route (`assessment.getExamSnapshot` v1, `GET /v1/internal/exams/snapshot`,
 * docs/architecture/W4M_ASSESSMENT_SOURCE.md §2.2). Mirrors the Planner W4-L snapshot test.
 *
 * Real HTTP server, the real PostgreSQL repository (embedded PGlite under `npm test`), a realistic multi-workload
 * Stage-1 registry (`EXAMS_SERVICE_AUTH_CALLERS_JSON`) and a spy on the snapshot source. Proves: bounded pagination in
 * (`date` DESC, `createdAt` DESC, `examId` ASC) with ONE watermark W on every page, live exams only; consistency with
 * the event stream; SNAPSHOT_STALE when the stream moved; INVALID_CURSOR on tampering / another learner's cursor (exact
 * error bodies the read-api client depends on); strict query validation; and that ONLY the allowlisted `read-api`
 * workload is served (authorization precedes validation and reads nothing). Synthetic callers, credentials and
 * learners only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  isAssessmentExamSnapshotResponse,
  type AssessmentExamChangedEvent,
  type AssessmentExamLiveState,
  type AssessmentExamSnapshotRequest,
  type AssessmentExamSnapshotResponse,
  type AssessmentExamState,
  type CreateExamRequest,
} from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createTestExamsDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { PostgresExamsRepository } from "../adapters/postgres-exams-repository.js";
import { InMemoryExamsRepository } from "../adapters/in-memory-exams-adapter.js";
import { createExamsApp, type ExamsAppInstance } from "../app.js";
import type { IExamsRepository } from "../domain/types.js";
import { encodeExamSnapshotCursor } from "../domain/exam-snapshot.js";

const PATH = "/v1/internal/exams/snapshot";
const READ_API = "read-api";
const CRED: Record<string, string> = {
  [READ_API]: "synthetic-w4m-read-api-to-exams-credential",
  core: "synthetic-w4m-core-to-exams-credential",
  "ai-api": "synthetic-w4m-ai-to-exams-credential",
  "read-api-ext": "synthetic-w4m-lookalike-to-exams-credential",
};
const LEGACY = "synthetic-w4m-legacy-universal-secret";
const TOKEN_A = "w4m-snapshot-jwt-user-a";

const auth = (callerId: string, credential: string) => createServiceAuthHeaders({ callerId, credential });
const own = (callerId: string) => auth(callerId, CRED[callerId]);

let db: TestPostgresInstance;
let repo: PostgresExamsRepository;
let strictApp: ExamsAppInstance;
let legacyApp: ExamsAppInstance;
let memoryApp: ExamsAppInstance;
let strictBase: string;
let legacyBase: string;
let memoryBase: string;
const USER_A = randomUUID();
const USER_B = randomUUID();
const EMPTY_USER = randomUUID();
const reads: AssessmentExamSnapshotRequest[] = [];
/** USER_A's exam ids in the order they were created. */
const createdA: string[] = [];

function appWith(repository: IExamsRepository, serviceName: string, callersJson: string | undefined): ExamsAppInstance {
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN_A, { sub: USER_A, role: "authenticated" });
  return createExamsApp({
    config: { port: 0, environment: "test", serviceName, serviceAuthCallersJson: callersJson, serviceSecret: LEGACY },
    verifier,
    repository,
  });
}

/** The real repository with a spy on the snapshot read (every request that REACHED the source). */
function spiedRepository(): IExamsRepository {
  const spy = Object.create(repo) as PostgresExamsRepository;
  spy.getExamSnapshot = async (request: AssessmentExamSnapshotRequest) => {
    reads.push(request);
    return repo.getExamSnapshot(request);
  };
  return spy;
}

function exam(date: string, subjectId = "turkce"): CreateExamRequest {
  return {
    date,
    name: "Snapshot denemesi",
    type: "genel_deneme",
    totalQuestions: 120,
    subjectResults: [
      { subjectId, correct: 10, wrong: 2, blank: 0 },
      { subjectId: "matematik", correct: 5, wrong: 1, blank: 0 },
    ],
  };
}

/** 12 exams over 6 dates (two per date, so `createdAt` breaks ties), one of them deleted again. */
async function seed(userId: string, ids: string[] = []): Promise<string[]> {
  for (let d = 1; d <= 6; d++) {
    for (let k = 0; k < 2; k++) ids.push((await repo.createExam(userId, exam(`2026-02-0${d}`))).id);
  }
  return ids;
}

beforeAll(async () => {
  db = await createTestExamsDatabase();
  repo = new PostgresExamsRepository(db.sql);
  await seed(USER_A, createdA);
  await repo.deleteExam(USER_A, createdA[3]);
  await seed(USER_B);

  strictApp = appWith(spiedRepository(), "kpss-exams-w4m-strict", JSON.stringify(CRED));
  strictBase = `http://127.0.0.1:${(await strictApp.server.listen(0)).port}`;
  legacyApp = appWith(spiedRepository(), "kpss-exams-w4m-legacy", undefined);
  legacyBase = `http://127.0.0.1:${(await legacyApp.server.listen(0)).port}`;
  memoryApp = appWith(new InMemoryExamsRepository(), "kpss-exams-w4m-memory", JSON.stringify(CRED));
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

async function page(qs: string): Promise<AssessmentExamSnapshotResponse> {
  const res = await snap(qs);
  expect(res.status, qs).toBe(200);
  const body = (await res.json()) as AssessmentExamSnapshotResponse;
  expect(isAssessmentExamSnapshotResponse(body)).toBe(true);
  return body;
}

async function allPages(userId: string, limit: number): Promise<AssessmentExamSnapshotResponse[]> {
  const pages: AssessmentExamSnapshotResponse[] = [];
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
 * failure code as an error detail — the W4-L `TYPED_FAILURE_TRANSPORT` discipline): anything else there is an untyped
 * 409 / 400, so this pins it on the producer side.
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

/** Snapshot order written here: date DESC, createdAt DESC, examId ASC. */
function inSnapshotOrder(exams: AssessmentExamLiveState[]): AssessmentExamLiveState[] {
  return [...exams].sort((a, b) =>
    a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.createdAt !== b.createdAt ? (a.createdAt < b.createdAt ? 1 : -1) : a.examId < b.examId ? -1 : 1,
  );
}

describe("W4-M snapshot — pagination, ordering, watermark", () => {
  it("pages the learner's 11 live exams in snapshot order with ONE watermark W on every page; the deleted exam is absent", async () => {
    const pages = await allPages(USER_A, 4);
    expect(pages.map((p) => p.exams.length)).toEqual([4, 4, 3]);
    expect(pages.map((p) => p.streamSequence)).toEqual([13, 13, 13]); // 12 creates + 1 delete
    expect(pages.every((p) => p.userId === USER_A)).toBe(true);
    expect(pages.at(-1)!.nextCursor).toBeNull();

    const exams = pages.flatMap((p) => p.exams);
    expect(exams).toEqual(inSnapshotOrder(exams));
    expect(exams.map((e) => e.examId).sort()).toEqual(createdA.filter((_, i) => i !== 3).sort());
    // within one date the LATER created exam comes first (createdAt DESC) — created order is known here
    const sixth = exams.filter((e) => e.date === "2026-02-06").map((e) => e.examId);
    expect(sixth).toEqual([createdA[11], createdA[10]]);
    for (const e of exams) {
      expect(e.userId).toBe(USER_A);
      expect(e.deleted).toBe(false);
      expect(e.subjectResults.map((s) => s.subjectId)).toEqual(["matematik", "turkce"]);
    }
  });

  it("the default (and maximum) page is 100 exams; one page holds them all", async () => {
    const p = await page(`userId=${USER_A}`);
    expect(p.exams).toHaveLength(11);
    expect(p.nextCursor).toBeNull();
  });

  it("a learner with no exams is an empty snapshot at W = 0", async () => {
    expect(await page(`userId=${EMPTY_USER}`)).toEqual({ userId: EMPTY_USER, streamSequence: 0, exams: [], nextCursor: null });
  });

  it("a page boundary inside a group of exams with the SAME date and createdAt continues by examId (no loss, no repeat)", async () => {
    const user = randomUUID();
    const ids = await seed(user);
    await db.sql`UPDATE exams SET date = '2026-07-07', created_at = '2026-07-07 07:07:07.070707+00' WHERE user_id = ${user}::uuid`;
    const pages = await allPages(user, 5);
    expect(pages.map((p) => p.exams.length)).toEqual([5, 5, 2]);
    expect(pages.flatMap((p) => p.exams.map((e) => e.examId))).toEqual([...ids].sort());
  });

  it("the snapshot at W equals the state obtained by replaying the learner's events 1..W (last event per exam, tombstones removed)", async () => {
    const user = randomUUID();
    const ids = await seed(user);
    await repo.updateExam(user, ids[0], { ...exam("2026-03-03"), totalQuestions: 77 });
    await repo.deleteExam(user, ids[5]);
    await repo.importBackup(user, {
      exams: ids.slice(0, 8).map((id, i) => ({ id, date: `2026-04-1${i}`, name: "x", publisher: null, type: "gy_brans" as const, durationMin: null, totalQuestions: 60, note: null })),
      examSubjectResults: [{ id: randomUUID(), examId: ids[1], subjectId: "tarih", correct: 9, wrong: 1, blank: 0 }],
      examTopicResults: [],
    });

    const rows = await db.sql<{ envelope: unknown }[]>`SELECT envelope FROM domain_outbox WHERE aggregate_id = ${user}`;
    const events = rows
      .map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as AssessmentExamChangedEvent)
      .sort((a, b) => a.aggregateVersion - b.aggregateVersion);
    const replayed = new Map<string, AssessmentExamState>();
    for (const e of events) replayed.set(e.payload.examId, e.payload);
    const live = [...replayed.values()].filter((s): s is AssessmentExamLiveState => !s.deleted);

    const snapshot = await page(`userId=${user}`);
    expect(snapshot.streamSequence).toBe(events.length);
    expect(snapshot.exams).toEqual(inSnapshotOrder(live));
    expect(snapshot.exams).toHaveLength(8);
  });
});

describe("W4-M snapshot — staleness and cursor integrity", () => {
  it("SNAPSHOT_STALE (409) when the learner's stream moved after the first page", async () => {
    const user = randomUUID();
    await seed(user);
    const first = await page(`userId=${user}&limit=5`);
    expect(first.nextCursor).not.toBeNull();

    await repo.deleteExam(user, first.exams[0].examId); // the stream moves to W + 1
    const err = await errorOf(await snap(`userId=${user}&limit=5&cursor=${encodeURIComponent(first.nextCursor!)}`));
    expect(err.codes).toContain("SNAPSHOT_STALE");
    expectTypedFailure(err, "SNAPSHOT_STALE");

    // a fresh snapshot restarts cleanly at the new watermark
    expect((await page(`userId=${user}&limit=5`)).streamSequence).toBe(first.streamSequence + 1);
  });

  it("a write that changes nothing does not invalidate an in-flight snapshot", async () => {
    const user = randomUUID();
    await seed(user);
    const first = await page(`userId=${user}&limit=5`);
    expect(await repo.deleteExam(user, randomUUID())).toBe(false); // nothing changes
    expect(await repo.updateExam(user, randomUUID(), exam("2026-01-01"))).toBe(false);
    const second = await page(`userId=${user}&limit=5&cursor=${encodeURIComponent(first.nextCursor!)}`);
    expect(second.streamSequence).toBe(first.streamSequence);
    expect(second.exams[0].date <= first.exams.at(-1)!.date).toBe(true);
  });

  it("INVALID_CURSOR (400) on garbage, non-canonical encodings, wrong version / shape and another learner's cursor; a forged W is STALE", async () => {
    const first = await page(`userId=${USER_A}&limit=3`);
    const good = first.nextCursor!;
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o), "utf8").toString("base64url");
    const last = first.exams.at(-1)!;
    const pos = { d: last.date, c: last.createdAt, e: last.examId };

    const invalid: Array<[string, string, string]> = [
      ["garbage", USER_A, "not-a-real-cursor"],
      ["non-base64url", USER_A, "abc+/=="],
      ["non-canonical padding", USER_A, `${good}=`],
      ["not JSON", USER_A, Buffer.from("{nope", "utf8").toString("base64url")],
      ["wrong version", USER_A, b64({ v: 2, u: USER_A, ...pos, w: 13 })],
      ["extra key", USER_A, b64({ v: 1, u: USER_A, ...pos, w: 13, x: 1 })],
      ["missing key", USER_A, b64({ v: 1, u: USER_A, d: pos.d, c: pos.c, w: 13 })],
      ["not a date", USER_A, b64({ v: 1, u: USER_A, ...pos, d: "2026-02-30", w: 13 })],
      ["year 0000 date", USER_A, b64({ v: 1, u: USER_A, ...pos, d: "0000-01-01", w: 13 })],
      ["offset timestamp", USER_A, b64({ v: 1, u: USER_A, ...pos, c: "2026-02-01T10:00:00+03:00", w: 13 })],
      ["not an exam id", USER_A, b64({ v: 1, u: USER_A, ...pos, e: "exam-1", w: 13 })],
      ["negative W", USER_A, b64({ v: 1, u: USER_A, ...pos, w: -1 })],
      ["another learner's cursor", USER_B, good],
    ];
    for (const [name, userId, cursor] of invalid) {
      const err = await errorOf(await snap(`userId=${userId}&limit=3&cursor=${encodeURIComponent(cursor)}`));
      expect(err.codes, name).toContain("INVALID_CURSOR");
      expectTypedFailure(err, "INVALID_CURSOR", name);
    }

    const forgedW = encodeExamSnapshotCursor({
      userId: USER_A,
      afterDate: last.date,
      afterCreatedAt: last.createdAt,
      afterExamId: last.examId,
      w: first.streamSequence + 7,
    });
    const stale = await errorOf(await snap(`userId=${USER_A}&limit=3&cursor=${encodeURIComponent(forgedW)}`));
    expect(stale.codes).toContain("SNAPSHOT_STALE");
    expectTypedFailure(stale, "SNAPSHOT_STALE", "forged W");
  });

  it("a forged position only moves the caller's read inside the learner it names", async () => {
    const all = (await page(`userId=${USER_A}`)).exams;
    const at = all[5];
    const forged = encodeExamSnapshotCursor({ userId: USER_A, afterDate: at.date, afterCreatedAt: at.createdAt, afterExamId: at.examId, w: 13 });
    const p = await page(`userId=${USER_A}&limit=100&cursor=${encodeURIComponent(forged)}`);
    expect(p.exams).toEqual(all.slice(6));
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

describe("W4-M snapshot — caller authorization (EXAMS_SERVICE_AUTH_CALLERS_JSON)", () => {
  function denials(): Array<[string, Record<string, string>]> {
    return [
      ["no credential", {}],
      ["caller id without credential", { "x-service-caller": READ_API }],
      ["credential without caller id", { "x-service-auth": CRED[READ_API] }],
      ["read-api with a wrong credential", auth(READ_API, "synthetic-w4m-never-registered")],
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
    const reference = await errorOf(await snap(`userId=${USER_A}`, auth(READ_API, "synthetic-w4m-never-registered")));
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
    expect(p.exams).toHaveLength(3);
    expect(reads).toHaveLength(before + 1);
    expect(reads.at(-1)).toEqual({ userId: USER_B, limit: 3 });
  });
});
