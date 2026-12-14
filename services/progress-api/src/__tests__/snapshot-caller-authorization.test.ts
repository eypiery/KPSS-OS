/**
 * @fileoverview W4-E — the Progress snapshot route authorizes the CALLER, not just the credential
 * (`GET /v1/internal/progress/study-sessions/snapshot`, `progress.getStudySessionSnapshot` v1).
 *
 * Real HTTP server, real repositories (embedded PGlite under `npm test`, real PostgreSQL when
 * `TEST_PROGRESS_DATABASE_URL` is set), a realistic multi-workload Stage-1 registry and a SPY on the snapshot source, so
 * "a denied caller reads nothing" is observed, not assumed. Synthetic callers, credentials and learners only.
 *
 * The snapshot's own semantics (first page, continuation, SNAPSHOT_STALE, INVALID_CURSOR, user-bound cursor, watermark,
 * ordering) are NOT re-proven here: `study-session-source-contract.test.ts` owns them and now runs them as the allowlisted
 * `read-api` caller against a multi-workload registry.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isGetStudySessionSnapshotResponse, type GetStudySessionSnapshotRequest, type StudySessionDto } from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createTestProgressDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createPostgresProgressRepositories } from "../adapters/postgres-progress-repository.js";
import { createProgressApp, type ProgressAppInstance } from "../app.js";
import type { ProgressRepositories } from "../domain/types.js";

const SNAPSHOT_PATH = "/v1/internal/progress/study-sessions/snapshot";
const READ_API = "read-api";

// synthetic credentials — one distinct pair credential per workload
const CRED: Record<string, string> = {
  [READ_API]: "synthetic-w4e-read-api-to-progress-credential",
  "planner-api": "synthetic-w4e-planner-to-progress-credential",
  core: "synthetic-w4e-core-to-progress-credential",
  "ai-api": "synthetic-w4e-ai-to-progress-credential",
  "analytics-api": "synthetic-w4e-analytics-to-progress-credential",
  "read-api-ext": "synthetic-w4e-lookalike-to-progress-credential",
};
const LEGACY = "synthetic-w4e-legacy-universal-secret";
const NOT_REGISTERED = "synthetic-w4e-never-registered-credential";
const TOKEN_A = "w4e-jwt-user-a";
const FORGED_BEARER = "w4e-forged-bearer-token";

const USER_A = randomUUID();
const USER_B = randomUUID();

const OTHER_WORKLOADS = ["planner-api", "core", "analytics-api", "read-api-ext"] as const;

const auth = (callerId: string, credential: string, extra: Record<string, string> = {}) => createServiceAuthHeaders({ callerId, credential }, extra);
const own = (callerId: string) => auth(callerId, CRED[callerId]);

function dto(userId: string): StudySessionDto {
  return {
    id: randomUUID(),
    userId,
    date: "2026-09-08",
    subjectId: "matematik",
    topicId: "temel-kavramlar",
    taskId: null,
    questionCount: 10,
    correct: 7,
    wrong: 2,
    blank: 1,
    durationMin: 25,
    source: null,
    createdAt: "2026-09-08T08:00:00.000Z",
  };
}

/** The error envelope without its per-request fields (request id, timestamp) — what a client could compare between two denials. */
async function envelope(res: Response): Promise<{ status: number; error: unknown }> {
  const body = (await res.json()) as { error?: Record<string, unknown> };
  const error: Record<string, unknown> = { ...(body.error ?? {}) };
  delete error.requestId;
  delete error.timestamp;
  return { status: res.status, error };
}

let db: TestPostgresInstance;
let strictApp: ProgressAppInstance;
let legacyApp: ProgressAppInstance;
let strictBase: string;
let legacyBase: string;
let repos: ProgressRepositories;
/** Every request that actually REACHED the snapshot source, per app. */
const strictReads: GetStudySessionSnapshotRequest[] = [];
const legacyReads: GetStudySessionSnapshotRequest[] = [];

function spied(reads: GetStudySessionSnapshotRequest[]): ProgressRepositories {
  const source = repos.studySessionSource!;
  return {
    ...repos,
    studySessionSource: {
      getStudySessionSnapshot: async (request) => {
        reads.push(request);
        return source.getStudySessionSnapshot(request);
      },
    },
  };
}

beforeAll(async () => {
  db = await createTestProgressDatabase();
  repos = createPostgresProgressRepositories(db.sql);
  await repos.backup.importBackup(USER_A, { studySessions: [dto(USER_A), dto(USER_A)] });

  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN_A, { sub: USER_A, role: "authenticated" });

  // Stage 1 — a realistic registry of SIX registered workloads; the legacy secret is configured but inert in strict mode
  strictApp = createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-w4e-strict", serviceAuthCallersJson: JSON.stringify(CRED), serviceSecret: LEGACY },
    verifier,
    repositories: spied(strictReads),
  });
  strictBase = `http://127.0.0.1:${(await strictApp.server.listen(0)).port}`;

  // Stage 0 — NO registry: only the legacy universal secret authenticates (as the principal `stage0-legacy`)
  legacyApp = createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-w4e-legacy", serviceAuthCallersJson: undefined, serviceSecret: LEGACY },
    verifier,
    repositories: spied(legacyReads),
  });
  legacyBase = `http://127.0.0.1:${(await legacyApp.server.listen(0)).port}`;
});

afterAll(async () => {
  if (db) {
    await db.sql`DELETE FROM domain_outbox WHERE aggregate_id = ANY(${[USER_A, USER_B]}::text[]) OR envelope->'payload'->>'userId' = ANY(${[USER_A, USER_B]}::text[])`;
    await db.sql`DELETE FROM study_sessions WHERE user_id = ANY(${[USER_A, USER_B]}::uuid[])`;
    await db.sql`DELETE FROM study_session_stream WHERE user_id = ANY(${[USER_A, USER_B]}::uuid[])`;
  }
  await strictApp?.close();
  await legacyApp?.close();
  await db?.close();
});

const snap = (base: string, qs: string, headers: Record<string, string> = {}) => fetch(`${base}${SNAPSHOT_PATH}?${qs}`, { headers });
const strictSnap = (qs: string, headers: Record<string, string> = {}) => snap(strictBase, qs, headers);
const totals = (base: string, headers: Record<string, string>) => fetch(`${base}/v1/internal/progress/day-session-totals?userId=${USER_A}&date=2026-09-08`, { headers });

/** Every way a caller can fail to be the allowlisted workload, each with its own header set (Stage 1). */
function denials(): Array<[string, Record<string, string>]> {
  return [
    ["no credential at all", {}],
    ["a caller id with no credential", { "x-service-caller": READ_API }],
    ["a credential with no caller id", { "x-service-auth": CRED[READ_API] }],
    ["an unregistered caller with an arbitrary credential", auth("never-registered", NOT_REGISTERED)],
    ["read-api with a wrong credential", auth(READ_API, NOT_REGISTERED)],
    ["read-api with planner-api's credential (crossed)", auth(READ_API, CRED["planner-api"])],
    ["read-api with core's credential (crossed)", auth(READ_API, CRED.core)],
    ["planner-api with read-api's credential (crossed)", auth("planner-api", CRED[READ_API])],
    ["the legacy universal secret as x-service-auth (strict mode)", { "x-service-auth": LEGACY }],
    ["the legacy universal secret as a Bearer (strict mode)", { authorization: `Bearer ${LEGACY}` }],
    ["an end-user bearer", { authorization: `Bearer ${TOKEN_A}` }],
    ["an end-user bearer naming another learner", { authorization: `Bearer ${TOKEN_A}`, "x-user-id": USER_B }],
    ["a bare x-user-id", { "x-user-id": USER_A }],
    ...OTHER_WORKLOADS.map((w): [string, Record<string, string>] => [`${w} with its OWN valid credential (authenticated, not allowlisted)`, own(w)]),
  ];
}

describe("W4-E — the allowlisted caller", () => {
  it("T1 read-api + its matching Progress credential is served: a valid neutral response about the NAMED learner, one source read", async () => {
    const before = strictReads.length;
    const res = await strictSnap(`userId=${USER_A}&limit=1`, own(READ_API));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(isGetStudySessionSnapshotResponse(body)).toBe(true);
    expect(body.userId).toBe(USER_A);
    expect(body.streamSequence).toBe(2);
    expect(body.items).toHaveLength(1);
    expect(strictReads).toHaveLength(before + 1);
    expect(strictReads.at(-1)).toMatchObject({ userId: USER_A, limit: 1 });
  });

  it("T11 untrusted identity headers are ignored: the learner is the query's, whatever x-user-id / a forged bearer claims", async () => {
    const plain = await (await strictSnap(`userId=${USER_A}`, own(READ_API))).json();
    const hostile = await (
      await strictSnap(`userId=${USER_A}`, { ...own(READ_API), "x-user-id": USER_B, authorization: `Bearer ${FORGED_BEARER}`, "x-forwarded-user": USER_B, "x-service-user": USER_B })
    ).json();
    expect(hostile).toEqual(plain);
    expect(hostile.userId).toBe(USER_A);
    // …and naming another learner is the CALLER's explicit choice, never the headers'
    const other = await (await strictSnap(`userId=${USER_B}`, { ...own(READ_API), "x-user-id": USER_A })).json();
    expect(other.userId).toBe(USER_B);
    expect(other.items).toEqual([]);
  });

  it("the policy never masks validation for the allowed caller: a malformed query is still a 400", async () => {
    for (const qs of ["", "userId=not-a-uuid", `userId=${USER_A}&limit=0`, `userId=${USER_A}&cursor=`]) {
      expect((await strictSnap(qs, own(READ_API))).status, qs).toBe(400);
    }
  });
});

describe("W4-E — every other caller class is denied", () => {
  it("T2/T3/T4/T6/T7/T8/T9/T10 each denial class gets a 403 on a valid, a malformed and a cursor-bearing query — and reads NOTHING", async () => {
    const queries = [`userId=${USER_A}`, `userId=${USER_A}&limit=1`, "userId=not-a-uuid", "", `userId=${USER_A}&cursor=not-a-real-cursor`, `userId=${USER_A}&limit=0`];
    const before = strictReads.length;
    for (const [name, headers] of denials()) {
      for (const qs of queries) {
        // 403 for EVERY query: authorization precedes input validation, so a denied caller cannot even learn the query's shape rules
        expect((await strictSnap(qs, headers)).status, `${name} :: ${qs || "(empty)"}`).toBe(403);
      }
    }
    expect(strictReads, "a denied caller must never cause a snapshot read").toHaveLength(before);
  });

  it("T6/T7 the denied workloads ARE authenticated: the same credential still serves an unrelated internal route (the policy is route-local)", async () => {
    for (const workload of OTHER_WORKLOADS) {
      expect((await totals(strictBase, own(workload))).status, `${workload} on an unrelated internal route`).toBe(200);
      expect((await strictSnap(`userId=${USER_A}`, own(workload))).status, `${workload} on the snapshot`).toBe(403);
    }
    // W10-H: ai-api is restricted by AI_PLATFORM_READ_ONLY_CALLER_IDS to opted-in AI context routes, so totals refuses it (401) and strictSnap denies it (403).
    expect((await totals(strictBase, own("ai-api"))).status, "ai-api on an unrelated internal route").toBe(401);
    expect((await strictSnap(`userId=${USER_A}`, own("ai-api"))).status, "ai-api on the snapshot").toBe(403);
  });

  it("T8/T9/T10 a crossed credential fails at AUTHENTICATION: it is refused on an unrelated internal route too", async () => {
    const crossed = [auth(READ_API, CRED["planner-api"]), auth(READ_API, CRED.core), auth("planner-api", CRED[READ_API]), auth("core", CRED[READ_API])];
    for (const headers of crossed) {
      expect((await totals(strictBase, headers)).status).toBeGreaterThanOrEqual(400);
      expect((await strictSnap(`userId=${USER_A}`, headers)).status).toBe(403);
    }
  });

  it("no prefix, suffix or pattern matching: a registered look-alike of read-api is denied", async () => {
    expect((await totals(strictBase, own("read-api-ext"))).status).toBe(200); // registered and authenticated…
    expect((await strictSnap(`userId=${USER_A}`, own("read-api-ext"))).status).toBe(403); // …but not read-api
  });
});

describe("W4-E — Stage 0 (no registry): the legacy universal secret is authenticated but may NOT read the snapshot", () => {
  it("T5 the legacy secret — as x-service-auth, as a Bearer, and with a spoofed read-api caller header — is denied and reads nothing", async () => {
    const before = legacyReads.length;
    const attempts: Array<Record<string, string>> = [
      { "x-service-auth": LEGACY },
      { authorization: `Bearer ${LEGACY}` },
      { "x-service-auth": LEGACY, "x-service-caller": READ_API }, // the header is ignored in Stage 0; authorization must not believe it
      { authorization: `Bearer ${LEGACY}`, "x-service-caller": READ_API },
    ];
    for (const headers of attempts) {
      expect((await snap(legacyBase, `userId=${USER_A}`, headers)).status, JSON.stringify(Object.keys(headers))).toBe(403);
    }
    expect(legacyReads).toHaveLength(before);
  });

  it("an end-user bearer is still denied in Stage 0", async () => {
    expect((await snap(legacyBase, `userId=${USER_A}`, { authorization: `Bearer ${TOKEN_A}` })).status).toBe(403);
    expect(legacyReads).toHaveLength(0);
  });

  it("Stage 0 is NOT disabled globally: the same legacy secret still serves an unrelated internal route", async () => {
    expect((await totals(legacyBase, { "x-service-auth": LEGACY })).status).toBe(200);
  });
});

describe("W4-E — a denial reveals nothing", () => {
  it("T13 every denial is the SAME envelope as a plain authentication failure — no policy, no caller names, no learner, no data", async () => {
    const baseline = await envelope(await strictSnap(`userId=${USER_A}`));
    expect(baseline.status).toBe(403);
    const bodies: string[] = [JSON.stringify(baseline)];
    for (const [name, headers] of denials()) {
      const res = await strictSnap(`userId=${USER_A}&limit=1`, headers);
      const body = await res.clone().text();
      bodies.push(body);
      expect(await envelope(res), name).toEqual(baseline);
    }
    // the Stage-0 principal gets the same envelope too
    expect(await envelope(await snap(legacyBase, `userId=${USER_A}`, { "x-service-auth": LEGACY }))).toEqual(baseline);

    const text = bodies.join("\n");
    for (const forbidden of [USER_A, USER_B, "streamSequence", "items", "nextCursor", "allow", "allowlist", "authoriz", "policy", ...Object.keys(CRED), ...Object.values(CRED), LEGACY, TOKEN_A, FORGED_BEARER]) {
      expect(text, `a denial leaked ${forbidden}`).not.toContain(forbidden);
    }
  });

  it("T12 across the whole file no denied request ever produced a source read — only the allowlisted calls did", () => {
    for (const read of strictReads) expect([USER_A, USER_B]).toContain(read.userId);
    expect(legacyReads).toHaveLength(0);
  });
});
