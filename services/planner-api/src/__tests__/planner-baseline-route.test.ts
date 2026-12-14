/**
 * W8-B — `planner.get-planner-baseline` v1 over real HTTP (WAVE8_EXECUTION_BRIEF T6, §4 W8-B).
 *
 *  - authorization BEFORE parsing: `read-api`, `platform-learning`, `platform-preparation`, `core`, a look-alike, the
 *    Stage-0 principal, a wrong credential and an unauthenticated request get the identical 403 — also with an invalid
 *    `limit` (0, 11, missing, non-decimal) or an unknown key — and the source is never read;
 *  - strict parsing for `platform-planner`: `limit` 0 / 11 / missing / non-decimal / fractional, a malformed
 *    `afterUserId` or an unknown key → 400; `limit` 1 and 10 and an upper-case cursor are accepted;
 *  - the response over the real PostgreSQL adapter (embedded engine under `npm test`, the database of
 *    `TEST_PLANNER_DATABASE_URL` when set): ascending uuid keyset pages cover every learner exactly once, positions are 0
 *    when no stream row exists and equal `last_sequence` otherwise, every page is Ajv-valid against the resolved W8-C
 *    schema, satisfies both page rules, and every `rowSha256` equals the contract's recomputation — including the rows of
 *    a learner provisioned by the real legacy writer;
 *  - wiring: `createPlannerApp({ dbClient })` registers the route (the `PL/app.ts` line); the in-memory app does not.
 * Snapshot consistency under concurrent writers is proven only on PG17 (`planner-baseline.live-pg.test.ts`); the
 * W8-C golden round trip is in `planner-legacy-values.test.ts`. Synthetic callers, credentials and learners only.
 */

import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  hasPlannerBaselinePageOrder,
  hasPlannerBaselineRowIntegrity,
  isGetPlannerBaselineResponse,
  type GetPlannerBaselineResponse,
} from "@kpss/contracts";
import {
  HttpServer,
  TestTokenVerifier,
  createLogger,
  createServiceAuthHeaders,
  createServiceAuthPolicy,
  type ServiceAuthPolicy,
} from "@kpss/service-core";
import { createPlannerApp, type PlannerAppInstance } from "../app.js";
import { InMemoryPlannerRepository } from "../adapters/in-memory-planner-repository.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import { CanonicalPlannerCurriculumProvider } from "../adapters/providers.js";
import { MockPlannerClock } from "../domain/clock.js";
import type { PlannerBaselineRequest, PlannerBaselineSource } from "../domain/planner-legacy-values.js";
import { PLANNER_BASELINE_PATH, registerPlannerBaselineRoute } from "../routes/planner-baseline.js";
import { createTestPlannerDatabase, type TestPostgresInstance } from "./test-pg-helper.js";

const CRED: Record<string, string> = {
  "platform-planner": "synthetic-w8b-route-platform-planner-credential",
  "read-api": "synthetic-w8b-route-read-api-credential",
  "platform-learning": "synthetic-w8b-route-platform-learning-credential",
  "platform-preparation": "synthetic-w8b-route-platform-preparation-credential",
  core: "synthetic-w8b-route-core-credential",
  "platform-planner-ext": "synthetic-w8b-route-lookalike-credential",
};
const LEGACY = "synthetic-w8b-route-legacy-secret";
const own = (callerId: string) => createServiceAuthHeaders({ callerId, credential: CRED[callerId]! });

async function errorBody(res: Response): Promise<{ status: number; code: string; message: string }> {
  const body = (await res.json()) as { error: { code: string; message: string } };
  return { status: res.status, code: body.error.code, message: body.error.message };
}

// ---------------------------------------------------------------------------------------------------------------------
// Authorization and parsing on a bare server with a recording source (no database)
// ---------------------------------------------------------------------------------------------------------------------

describe("W8-B planner baseline route — authorization before parsing, strict parsing", () => {
  const reads: PlannerBaselineRequest[] = [];
  const source: PlannerBaselineSource = {
    async getPlannerBaselinePage(request) {
      reads.push(request);
      return { learners: [], nextAfterUserId: null };
    },
  };
  let server: HttpServer;
  let base: string;

  beforeAll(async () => {
    server = new HttpServer({ serviceName: "kpss-planner-w8b-route", logger: createLogger("kpss-planner-w8b-route", { env: "test" }) });
    const policy: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: JSON.stringify(CRED), legacySecret: LEGACY, configName: "PLANNER_SERVICE_AUTH_CALLERS_JSON" });
    registerPlannerBaselineRoute(server, source, policy);
    base = `http://127.0.0.1:${(await server.listen(0)).port}${PLANNER_BASELINE_PATH}`;
  });
  afterAll(async () => {
    await server?.close();
  });

  const DENIED: ReadonlyArray<readonly [string, Record<string, string>]> = [
    ["read-api", own("read-api")],
    ["platform-learning", own("platform-learning")],
    ["platform-preparation", own("platform-preparation")],
    ["core", own("core")],
    ["a look-alike caller id", own("platform-planner-ext")],
    ["a wrong credential for platform-planner", createServiceAuthHeaders({ callerId: "platform-planner", credential: "synthetic-w8b-wrong" })],
    ["an unknown caller", createServiceAuthHeaders({ callerId: "unknown-workload", credential: "synthetic-w8b-unknown" })],
    ["the Stage-0 universal secret naming platform-planner", { "x-service-auth": LEGACY, "x-service-caller": "platform-planner" }],
    ["no credential", {}],
  ];
  const QUERIES = ["?limit=5", "?limit=0", "?limit=11", "", "?limit=abc", "?limit=5&userId=00000000-0000-4000-8000-000000000001", "?afterUserId=nope&limit=5"];

  it.each(DENIED.map(([label, headers]) => [label, headers] as const))("%s gets the identical 403 for every query (valid or not) and the source is never read", async (_label, headers) => {
    const reference = await errorBody(await fetch(`${base}?limit=5`, { headers: createServiceAuthHeaders({ callerId: "core", credential: "synthetic-w8b-wrong" }) }));
    expect(reference).toEqual({ status: 403, code: "FORBIDDEN", message: "Invalid service authentication credential." });
    const before = reads.length;
    for (const query of QUERIES) {
      expect(await errorBody(await fetch(`${base}${query}`, { headers })), query).toEqual(reference);
    }
    expect(reads.length).toBe(before);
  });

  it.each([
    ["limit 0", "?limit=0", "INVALID_LIMIT"],
    ["limit 11", "?limit=11", "INVALID_LIMIT"],
    ["limit missing", "", "INVALID_LIMIT"],
    ["limit empty", "?limit=", "INVALID_LIMIT"],
    ["limit non-decimal", "?limit=0x5", "INVALID_LIMIT"],
    ["limit fractional", "?limit=2.5", "INVALID_LIMIT"],
    ["limit negative", "?limit=-1", "INVALID_LIMIT"],
    ["afterUserId malformed", "?limit=5&afterUserId=learner-1", "INVALID_CURSOR"],
    ["afterUserId empty", "?limit=5&afterUserId=", "INVALID_CURSOR"],
    ["a client-selected learner", "?limit=5&userId=00000000-0000-4000-8000-000000000001", "UNKNOWN_PARAMETER"],
    ["a preparation key", "?limit=5&preparationKey=x", "UNKNOWN_PARAMETER"],
  ])("platform-planner: %s → 400", async (_label, query, code) => {
    const before = reads.length;
    const res = await fetch(`${base}${query}`, { headers: own("platform-planner") });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { details?: Array<{ code: string }> } };
    expect(JSON.stringify(body.error)).toContain(code);
    expect(reads.length).toBe(before);
  });

  it("platform-planner: limit 1 and 10 and an upper-case cursor (lower-cased) reach the source unchanged otherwise", async () => {
    const before = reads.length;
    for (const query of ["?limit=1", "?limit=10", "?afterUserId=ABCDEF00-0000-4000-8000-0000000000AA&limit=3"]) {
      const res = await fetch(`${base}${query}`, { headers: own("platform-planner") });
      expect(res.status, query).toBe(200);
      expect(await res.json()).toEqual({ learners: [], nextAfterUserId: null });
    }
    expect(reads.slice(before)).toEqual([{ limit: 1 }, { limit: 10 }, { afterUserId: "abcdef00-0000-4000-8000-0000000000aa", limit: 3 }]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// The composed app over the real PostgreSQL adapter
// ---------------------------------------------------------------------------------------------------------------------

describe("W8-B planner baseline route — the composed app over the real PostgreSQL adapter", () => {
  let db: TestPostgresInstance;
  let app: PlannerAppInstance;
  let base: string;
  let validateResponse: ((v: unknown) => boolean) & { errors?: unknown };
  // a random 32-bit prefix keeps this file's learners in their own keyset range (a persistent live DB may hold others)
  const prefix = randomBytes(4).toString("hex");
  const learner = (n: number) => `${prefix}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
  const before0 = `${prefix}-0000-4000-8000-000000000000`;

  beforeAll(async () => {
    db = await createTestPlannerDatabase();
    app = createPlannerApp({
      config: { port: 0, environment: "test", serviceName: "kpss-planner-w8b-app", serviceAuthCallersJson: JSON.stringify(CRED), serviceSecret: LEGACY },
      verifier: new TestTokenVerifier(),
      dbClient: db.sql,
      clock: new MockPlannerClock("2026-07-15"),
    });
    base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
    const { resolveGraph } = await import("../../../../contracts/codegen/resolve.mjs");
    const { def } = await resolveGraph();
    validateResponse = def("queries/planner.get-planner-baseline.v1.json", "GetPlannerBaselineResponse") as typeof validateResponse;
  });
  afterAll(async () => {
    await app?.close();
    await db?.close();
  });

  async function getPage(query: string): Promise<GetPlannerBaselineResponse> {
    const res = await fetch(`${base}${PLANNER_BASELINE_PATH}${query}`, { headers: own("platform-planner") });
    expect(res.status, query).toBe(200);
    const page = (await res.json()) as GetPlannerBaselineResponse;
    expect(validateResponse(page), JSON.stringify(validateResponse.errors)).toBe(true);
    expect(isGetPlannerBaselineResponse(page)).toBe(true);
    expect(page.learners.every(hasPlannerBaselineRowIntegrity)).toBe(true);
    return page;
  }

  it("keyset pages (limit 3) cover each of 7 learners exactly once, ascending; positions are 0 without a stream row", async () => {
    const ids = [1, 2, 3, 4, 5, 6, 7].map(learner);
    // learners 1–3: a day with a task (no stream row); 4: a task-less day; 5: only a planner_stream row;
    // 6: only a planner_fact_stream row; 7: rows AND both stream rows
    for (const [i, u] of ids.entries()) {
      const n = i + 1;
      if (n <= 4 || n === 7) {
        const day = `${prefix}-0000-4000-8000-0000000d${n.toString(16).padStart(4, "0")}`;
        await db.sql`INSERT INTO program_days (id, user_id, date, day_number, phase) VALUES (${day}::uuid, ${u}::uuid, DATE '2026-07-15', 1, 'temel')`;
        if (n !== 4) {
          await db.sql`INSERT INTO tasks (user_id, program_day_id, subject_key, topic_key, type, title, sort_order) VALUES (${u}::uuid, ${day}::uuid, 'matematik', 'temel-kavramlar', 'konu_calisma', ${`Görev ${n}`}, 1)`;
        }
      }
    }
    await db.sql`INSERT INTO planner_stream (user_id, last_sequence) VALUES (${ids[4]!}::uuid, 3), (${ids[6]!}::uuid, 5)`;
    await db.sql`INSERT INTO planner_fact_stream (user_id, last_sequence) VALUES (${ids[5]!}::uuid, 9), (${ids[6]!}::uuid, 12)`;

    const seen: string[] = [];
    const pages: GetPlannerBaselineResponse[] = [];
    let after: string = before0;
    for (let guard = 0; guard < 10; guard++) {
      const page = await getPage(`?afterUserId=${after}&limit=3`);
      expect(hasPlannerBaselinePageOrder(page, 3)).toBe(true);
      const mine = page.learners.filter((l) => l.userId.startsWith(prefix));
      pages.push({ ...page, learners: mine });
      seen.push(...mine.map((l) => l.userId));
      if (page.nextAfterUserId === null || mine.length < page.learners.length) break;
      after = page.nextAfterUserId;
    }
    expect(seen).toEqual(ids);
    expect(pages.map((p) => p.learners.length).slice(0, 3)).toEqual([3, 3, 1]);
    const byUser = new Map(pages.flatMap((p) => p.learners).map((l) => [l.userId, l]));
    expect(ids.map((u) => [byUser.get(u)!.plannerStreamPosition, byUser.get(u)!.plannerFactStreamPosition])).toEqual([
      [0, 0], [0, 0], [0, 0], [0, 0], [3, 0], [0, 9], [5, 12],
    ]);
    expect(ids.map((u) => [byUser.get(u)!.days.length, byUser.get(u)!.tasks.length])).toEqual([
      [1, 1], [1, 1], [1, 1], [1, 0], [0, 0], [0, 0], [1, 1],
    ]);
    const t1 = byUser.get(ids[0]!)!.tasks[0]!;
    expect([t1.title, t1.subjectKey, t1.topicKey, t1.topicKeyOversize, t1.status, t1.carryCount, t1.cancelNote]).toEqual(["Görev 1", "matematik", "temel-kavramlar", null, "bekliyor", 0, null]);
    // a page whose cursor is the last learner of the range is empty for this range
    const tail = await getPage(`?afterUserId=${ids[6]!}&limit=10`);
    expect(tail.learners.filter((l) => l.userId.startsWith(prefix))).toEqual([]);
  });

  it("a learner provisioned by the real legacy writer: every row valid with a contract-equal rowSha256; positions equal the stream rows", async () => {
    const u = learner(0x100);
    const repo = new PostgresPlannerRepository(db.sql);
    const result = await repo.ensureProvisioned(u, "2026-07-15", new CanonicalPlannerCurriculumProvider());
    expect(result).toBeDefined();
    const page = await getPage(`?afterUserId=${learner(0xff)}&limit=1`);
    const [l] = page.learners;
    expect(l!.userId).toBe(u);
    const [days] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM program_days WHERE user_id = ${u}::uuid`;
    const [tasks] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM tasks WHERE user_id = ${u}::uuid`;
    expect([l!.days.length, l!.tasks.length]).toEqual([days!.n, tasks!.n]);
    expect(l!.days.length).toBe(82);
    expect(l!.tasks.length).toBe(399);
    const [ps] = await db.sql<{ s: string }[]>`SELECT COALESCE((SELECT last_sequence FROM planner_stream WHERE user_id = ${u}::uuid), 0)::text AS s`;
    const [pf] = await db.sql<{ s: string }[]>`SELECT COALESCE((SELECT last_sequence FROM planner_fact_stream WHERE user_id = ${u}::uuid), 0)::text AS s`;
    expect([l!.plannerStreamPosition, l!.plannerFactStreamPosition]).toEqual([Number(ps!.s), Number(pf!.s)]);
    expect(l!.plannerStreamPosition).toBe(82);
    expect(l!.days.map((d) => d.dayDate)).toEqual([...l!.days.map((d) => d.dayDate)].sort());
    expect(l!.days[0]).toMatchObject({ dayDate: "2026-07-15", dayNumber: 1, closedAt: null, note: null, noteDigest: null });
  });

  it("wiring: the in-memory app (no PostgreSQL source) does not register the route", async () => {
    const memory = createPlannerApp({
      // no database URL (not even from TEST_PLANNER_DATABASE_URL) → no PostgreSQL client → no baseline source
      config: { port: 0, environment: "test", serviceName: "kpss-planner-w8b-memory", serviceAuthCallersJson: JSON.stringify(CRED), serviceSecret: LEGACY, databaseUrl: undefined },
      verifier: new TestTokenVerifier(),
      repository: new InMemoryPlannerRepository(),
      clock: new MockPlannerClock("2026-07-15"),
    });
    try {
      const port = (await memory.server.listen(0)).port;
      const res = await fetch(`http://127.0.0.1:${port}${PLANNER_BASELINE_PATH}?limit=1`, { headers: own("platform-planner") });
      expect(res.status).toBe(404);
    } finally {
      await memory.close();
    }
  });
});
