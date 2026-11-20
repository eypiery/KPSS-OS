/**
 * W7-N (WAVE7_EXECUTION_BRIEF §4 "W7-N", §3.6 item 4) — the local progress-api writer fence drill.
 *
 * PostgreSQL 17 + the REAL progress-api (its HTTP app over the Postgres repositories, listening on loopback):
 *  - after `fence-progress-writer` every write route errors, the direct DB probe raises (for the owner too, and under
 *    `session_replication_role = replica`), reads keep working and `domain_outbox` gets no row;
 *  - `verify-progress-fence` says FENCED only with BOTH negatives (a DB-side fence alone, with the service writing to
 *    another database, is NOT_FENCED; a partial fence is NOT_FENCED);
 *  - a lock timeout during the fence rolls the whole change back and verify then gives an explicit NOT_FENCED;
 *  - `--unfence` (local pre-authority drill only, explicitly confirmed) restores writes.
 *
 * Plus, always: the verdict / classification rules, the route list pinned against the registered progress-api write
 * routes, and the placement gate (no Progress SQL text, no Drizzle Progress table call and no DB client in
 * `src/lib/migration/learning/*`, W7-K's `expected-learning-state.ts` included).
 *
 * The database half runs on the W7 live lane only (`W7_LIVE_PG_REQUIRED=1 W7_PROGRESS_LIVE_PG_URL=<PG17 admin URL>`;
 * T17 — unset → that describe is skipped, which is evidence of nothing). Synthetic learner and token only.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { TestTokenVerifier } from "@kpss/service-core";
import {
  DB_PROBE_OPERATIONS,
  EXPECTED_ROUTE_OUTCOMES,
  FENCED_PROGRESS_TABLES,
  FENCE_ROUTE_PROBES,
  FENCE_TRIGGER_TGTYPE,
  PRE_AUTHORITY_DRILL_NOTICE,
  assessApiDbBinding,
  assessFenceCatalog,
  classifyDbProbe,
  classifyFenceChangeFailure,
  classifyRouteProbe,
  decideFenceVerdict,
  formatFenceReport,
  shouldStopRouteProbes,
  type FenceCatalogRow,
  type RouteProbeOutcome,
} from "@/lib/migration/learning/progress-fence";
import {
  createProgressScratchDatabase,
  W7_LIVE_PG_REQUIRED,
  type ProgressScratchDatabase,
} from "../../services/progress-api/src/__tests__/support/w7-live-pg-lane";
import { createPostgresProgressRepositories } from "../../services/progress-api/src/adapters/postgres-progress-repository";
import { createProgressApp, type ProgressAppInstance } from "../../services/progress-api/src/app";
import { FENCE_USAGE, runFenceCli } from "../../scripts/learning/fence-progress-writer";
import { VERIFY_USAGE, assertLoopbackApiUrl, exportBindingInput, runRouteProbes, runVerifyCli } from "../../scripts/learning/verify-progress-fence";

const REPO = path.resolve(__dirname, "../..");

// ---------------------------------------------------------------------------------------------------------------------
// pure rules (always run)
// ---------------------------------------------------------------------------------------------------------------------

const fencedCatalog = (): FenceCatalogRow[] =>
  FENCED_PROGRESS_TABLES.map((table) => ({ table, relationExists: true, triggerPresent: true, enabled: "A", tgtype: FENCE_TRIGGER_TGTYPE, functionName: "learning_authority_moved_fence" }));
const raisedProbes = () =>
  FENCED_PROGRESS_TABLES.flatMap((table) => DB_PROBE_OPERATIONS.map((operation) => ({ table, operation, outcome: "RAISED_FENCE" as const })));
const rejectedRoutes = (): Array<{ id: string; outcome: RouteProbeOutcome }> =>
  FENCE_ROUTE_PROBES.map((p) => ({ id: p.id, outcome: p.expectation === "MASKED_404" ? "REJECTED_MASKED" : "REJECTED_BY_FENCE" }));

describe("W7-N progress fence — verdict and classification rules", () => {
  it("FENCED only when the catalog is complete AND every DB probe raised AND every route failed as expected", () => {
    const catalog = assessFenceCatalog(fencedCatalog());
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() })).toEqual({ verdict: "FENCED", reasons: [] });

    // the DB side alone is not enough
    const routesAccepted = rejectedRoutes().map((r, i) => (i === 0 ? { ...r, outcome: "WRITE_ACCEPTED" as const } : r));
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes(), routeProbes: routesAccepted }).verdict).toBe("NOT_FENCED");
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes(), routeProbes: rejectedRoutes().slice(1) }).verdict).toBe("NOT_FENCED");
    // the route side alone is not enough
    const oneAccepted = raisedProbes().map((p, i) => (i === 4 ? { ...p, outcome: "ACCEPTED" as const } : p));
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: oneAccepted, routeProbes: rejectedRoutes() }).verdict).toBe("NOT_FENCED");
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes().slice(1), routeProbes: rejectedRoutes() }).verdict).toBe("NOT_FENCED");
    // an incomplete catalog, an unread catalog, an error, a timeout or an ambiguous route is not success
    const partial = assessFenceCatalog(fencedCatalog().map((r) => (r.table === "sr_reviews" ? { ...r, triggerPresent: false } : r)));
    expect(decideFenceVerdict({ binding: "MATCHED", catalog: partial, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() }).reasons).toEqual(["CATALOG sr_reviews: TRIGGER_MISSING"]);
    expect(decideFenceVerdict({ binding: "MATCHED", catalog: null, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() }).verdict).toBe("NOT_FENCED");
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes(), routeProbes: rejectedRoutes(), errors: ["x"] }).verdict).toBe("NOT_FENCED");
    for (const outcome of ["TIMEOUT", "UNEXPECTED_ERROR"] as const) {
      const probes = raisedProbes().map((p, i) => (i === 0 ? { ...p, outcome } : p));
      expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: probes, routeProbes: rejectedRoutes() }).verdict).toBe("NOT_FENCED");
    }
    for (const outcome of ["AMBIGUOUS_TRANSPORT", "NO_TARGET", "STATE_CHANGED", "UNEXPECTED_REJECTION", "NOT_RUN"] as const) {
      const routes = rejectedRoutes().map((r, i) => (i === 2 ? { ...r, outcome } : r));
      expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes(), routeProbes: routes }).verdict).toBe("NOT_FENCED");
    }
  });

  it("FENCED needs the API bound to the probed database; route probes stop at the first unexpected outcome", () => {
    const catalog = assessFenceCatalog(fencedCatalog());
    for (const binding of ["MISMATCH", "UNPROVEN", "NOT_CHECKED"] as const) {
      const d = decideFenceVerdict({ binding, catalog, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() });
      expect(d).toEqual({ verdict: "NOT_FENCED", reasons: [`API_DB_BINDING: ${binding}`] });
    }
    const rows = { study_sessions: 2, wrong_answers: 1, sr_items: 2, sr_reviews: 0, user_topic_progress: 1 };
    const base = { exportedRows: rows, exportedIds: 5, foundIds: 5, owners: 1, ownerRows: rows };
    expect(assessApiDbBinding(base)).toBe("MATCHED");
    expect(assessApiDbBinding(null)).toBe("UNPROVEN");
    expect(assessApiDbBinding({ ...base, exportedIds: 0, foundIds: 0 })).toBe("UNPROVEN");
    expect(assessApiDbBinding({ ...base, foundIds: 4 })).toBe("MISMATCH"); // an exported row is not in this database
    expect(assessApiDbBinding({ ...base, owners: 2, ownerRows: null })).toBe("MISMATCH");
    expect(assessApiDbBinding({ ...base, ownerRows: { ...rows, user_topic_progress: 2 } })).toBe("MISMATCH"); // different state
    for (const outcome of ["WRITE_ACCEPTED", "STATE_CHANGED", "UNEXPECTED_REJECTION", "AMBIGUOUS_TRANSPORT", "NO_TARGET", "NOT_RUN"] as const) {
      expect(shouldStopRouteProbes(outcome), outcome).toBe(true);
    }
    expect(shouldStopRouteProbes("REJECTED_BY_FENCE")).toBe(false);
    expect(shouldStopRouteProbes("REJECTED_MASKED")).toBe(false);
    // the destructive probes (import, cron, deletes) come after every create / update
    const ids = FENCE_ROUTE_PROBES.map((p) => p.id);
    const firstDestructive = Math.min(...["progress.import", "cron.mastery", "study-session.delete", "wrong-answer.delete"].map((id) => ids.indexOf(id)));
    for (const id of ["study-session.create", "study-session.update", "wrong-answer.create", "wrong-answer.update", "wrong-answer.photo", "review.submit", "topic.complete"]) {
      expect(ids.indexOf(id), id).toBeLessThan(firstDestructive);
    }
    expect(exportBindingInput({ userTopicProgress: [{ topicId: "t" }], wrongAnswers: [], srItems: [], srReviews: [{ id: "r1" }], studySessions: [] } as never)).toEqual({
      ids: { study_sessions: [], wrong_answers: [], sr_items: [], sr_reviews: ["r1"] },
      exportedRows: { study_sessions: 0, wrong_answers: 0, sr_items: 0, sr_reviews: 1, user_topic_progress: 1 },
    });
  });

  it("a service that accepts the first write receives no further probe (stop at the first unexpected outcome)", async () => {
    const writes: string[] = [];
    const state = {
      userTopicProgress: [{ topicId: "sozcukte-anlam" }],
      wrongAnswers: [{ id: "w1", subjectId: "turkce", topicId: "sozcukte-anlam", difficulty: "orta", mistakeReason: "r", correctReasoning: "c", tags: [] }],
      srItems: [{ id: "i1", refType: "konu", topicId: "sozcukte-anlam", status: "aktif" }],
      srReviews: [],
      studySessions: [{ id: "s1", subjectId: "turkce", topicId: "sozcukte-anlam", questionCount: 1, correct: 1, wrong: 0, blank: 0 }],
    };
    const server = http.createServer((req, res) => {
      if (req.method === "GET") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ...state, exportedAt: new Date().toISOString() }));
        return;
      }
      writes.push(`${req.method} ${req.url}`);
      req.resume();
      res.writeHead(201, { "content-type": "application/json" });
      res.end("{}");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const options = { progressDbUrl: "unused", progressApiUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, token: "t", requestTimeoutMs: 5_000 };
      const results = await runRouteProbes(options, { data: state as never, fingerprint: "x" });
      expect(writes).toEqual(["POST /v1/study-sessions"]);
      expect(results.map((r) => r.outcome)).toEqual(["WRITE_ACCEPTED", ...Array(FENCE_ROUTE_PROBES.length - 1).fill("NOT_RUN")]);
      expect(decideFenceVerdict({ binding: "MATCHED", catalog: assessFenceCatalog(fencedCatalog()), dbProbes: raisedProbes(), routeProbes: results }).verdict).toBe("NOT_FENCED");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("classifies catalog rows, DB probes, route probes and failed fence changes", () => {
    const states = assessFenceCatalog([
      { table: "study_sessions", relationExists: true, triggerPresent: true, enabled: "O", tgtype: FENCE_TRIGGER_TGTYPE, functionName: "learning_authority_moved_fence" },
      { table: "wrong_answers", relationExists: true, triggerPresent: true, enabled: "A", tgtype: FENCE_TRIGGER_TGTYPE | 1, functionName: "learning_authority_moved_fence" },
      { table: "sr_items", relationExists: false, triggerPresent: false, enabled: null, tgtype: null, functionName: null },
    ]).tables.map((t) => t.state);
    expect(states).toEqual(["TRIGGER_NOT_ALWAYS_ENABLED", "TRIGGER_WRONG_SHAPE", "TABLE_MISSING", "TABLE_MISSING", "TABLE_MISSING"]);

    expect(classifyDbProbe({ table: "sr_items", operation: "INSERT", kind: "accepted" })).toBe("ACCEPTED");
    expect(classifyDbProbe({ table: "sr_items", operation: "INSERT", kind: "error", sqlState: "P0001", message: "LEARNING_AUTHORITY_MOVED: INSERT on sr_items" })).toBe("RAISED_FENCE");
    expect(classifyDbProbe({ table: "sr_items", operation: "INSERT", kind: "error", sqlState: "55P03", message: "lock timeout" })).toBe("TIMEOUT");
    expect(classifyDbProbe({ table: "sr_items", operation: "INSERT", kind: "error", sqlState: "23503", message: "fk" })).toBe("UNEXPECTED_ERROR");

    const create = FENCE_ROUTE_PROBES.find((p) => p.id === "study-session.create")!;
    const masked = FENCE_ROUTE_PROBES.find((p) => p.id === "study-session.update")!;
    const body = '{"code":"INTERNAL_ERROR","message":"LEARNING_AUTHORITY_MOVED: INSERT on study_sessions is fenced"}';
    expect(classifyRouteProbe(create, { id: create.id, kind: "response", status: 500, body, stateUnchanged: true })).toBe("REJECTED_BY_FENCE");
    expect(classifyRouteProbe(create, { id: create.id, kind: "response", status: 500, body: "{}", stateUnchanged: true })).toBe("UNEXPECTED_REJECTION");
    expect(classifyRouteProbe(create, { id: create.id, kind: "response", status: 404, body: "{}", stateUnchanged: true })).toBe("UNEXPECTED_REJECTION");
    expect(classifyRouteProbe(create, { id: create.id, kind: "response", status: 400, body, stateUnchanged: true })).toBe("UNEXPECTED_REJECTION");
    expect(classifyRouteProbe(create, { id: create.id, kind: "response", status: 201, body: "{}", stateUnchanged: false })).toBe("WRITE_ACCEPTED");
    expect(classifyRouteProbe(create, { id: create.id, kind: "response", status: 500, body, stateUnchanged: false })).toBe("STATE_CHANGED");
    expect(classifyRouteProbe(create, { id: create.id, kind: "response", status: 500, body, stateUnchanged: null })).toBe("STATE_CHANGED");
    expect(classifyRouteProbe(create, { id: create.id, kind: "transport_failure", reason: "timeout" })).toBe("AMBIGUOUS_TRANSPORT");
    expect(classifyRouteProbe(masked, { id: masked.id, kind: "response", status: 404, body: "{}", stateUnchanged: true })).toBe("REJECTED_MASKED");
    expect(classifyRouteProbe(masked, { id: masked.id, kind: "no_target" })).toBe("NO_TARGET");
    expect([...EXPECTED_ROUTE_OUTCOMES].sort()).toEqual(["REJECTED_BY_FENCE", "REJECTED_MASKED"]);

    expect(classifyFenceChangeFailure("55P03", false)).toBe("NOT_APPLIED_TIMEOUT");
    expect(classifyFenceChangeFailure("57014", false)).toBe("NOT_APPLIED_TIMEOUT");
    expect(classifyFenceChangeFailure(null, true)).toBe("STATE_UNKNOWN");
    expect(classifyFenceChangeFailure("42501", false)).toBe("NOT_APPLIED_ERROR");
  });

  it("probes every progress-api write route (pinned against the registered routes; the two batch POSTs are reads)", () => {
    const routesDir = path.join(REPO, "services/progress-api/src/routes");
    const registered = new Set<string>();
    for (const file of fs.readdirSync(routesDir).filter((f) => f.endsWith(".ts"))) {
      const text = fs.readFileSync(path.join(routesDir, file), "utf8");
      for (const m of text.matchAll(/server\.(post|put|delete)\(\s*"([^"]+)"/g)) registered.add(`${m[1].toUpperCase()} ${m[2]}`);
    }
    const READ_ONLY_POSTS = ["POST /v1/study-sessions/tasks/batch-total-questions", "POST /v1/internal/progress/tasks/batch-total-questions"];
    for (const r of READ_ONLY_POSTS) expect(registered.delete(r), r).toBe(true);
    expect(new Set(FENCE_ROUTE_PROBES.map((p) => `${p.method} ${p.path}`))).toEqual(registered);
    expect(new Set(FENCE_ROUTE_PROBES.map((p) => p.id)).size).toBe(FENCE_ROUTE_PROBES.length);
  });

  it("help and reports carry the pre-authority notice; reports never print an identifier", () => {
    for (const text of [FENCE_USAGE, VERIFY_USAGE, PRE_AUTHORITY_DRILL_NOTICE]) {
      expect(text).toContain("LOCAL PRE-AUTHORITY DRILL ONLY");
      expect(text).toContain("NOT the §M17.4 rollback");
      expect(text).toContain("§M36");
      expect(text).toContain("W7-EXT-CUTOVER");
    }
    expect(() => formatFenceReport({ x: randomUUID() })).toThrow(/identifier/);
    expect(assertLoopbackApiUrl("http://127.0.0.1:3005")).toBe("http://127.0.0.1:3005");
    for (const bad of ["https://127.0.0.1:1", "http://progress.example.com", "http://127.0.0.1:1/v1", "http://u:p@127.0.0.1:1"]) {
      expect(() => assertLoopbackApiUrl(bad)).toThrow(/refused/);
    }
  });

  it("refuses a non-local DB URL and --unfence without the drill confirmation, before connecting", async () => {
    const remote = await runFenceCli(["--progress-db-url", "postgres://u:secret@progress.example.com:5432/p"]);
    expect(remote.exitCode).toBe(2);
    expect(remote.output).not.toContain("secret");
    expect((await runFenceCli(["--progress-db-url", "postgres://u:p@127.0.0.1:1/p", "--unfence"])).exitCode).toBe(2);
    expect((await runFenceCli(["--bogus"])).exitCode).toBe(2);
    expect((await runFenceCli(["--help"])).output).toContain("--unfence");
    const tokenFile = path.join(os.tmpdir(), `w7n-token-${randomUUID()}`);
    fs.writeFileSync(tokenFile, "t");
    try {
      expect((await runVerifyCli(["--progress-db-url", "postgres://u:p@db.example.com/p", "--progress-api-url", "http://127.0.0.1:1", "--token-file", tokenFile])).exitCode).toBe(2);
      expect((await runVerifyCli(["--progress-db-url", "postgres://u:p@127.0.0.1:1/p", "--progress-api-url", "http://10.0.0.1:1", "--token-file", tokenFile])).exitCode).toBe(2);
    } finally {
      fs.rmSync(tokenFile, { force: true });
    }
  });

  it("placement gate: src/lib/migration/learning/* holds no Progress SQL text, no Drizzle Progress table call and no DB client", () => {
    const dir = path.join(REPO, "src/lib/migration/learning");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".ts"));
    expect(files).toEqual(expect.arrayContaining(["progress-fence.ts", "topic-reference-census.ts", "topic-concept-worksheet.ts", "expected-learning-state.ts"]));
    const tables = ["study_sessions", "wrong_answers", "sr_items", "sr_reviews", "user_topic_progress"].join("|");
    const drizzle = ["studySessions", "srItems", "srReviews", "wrongAnswers", "topicProgress", "userTopicProgress"].join("|");
    const sqlText = new RegExp(`\\b(?:DELETE\\s+FROM|FROM|INTO|JOIN)\\s+(?:${tables})\\b`, "i");
    const updateText = new RegExp(`\\bUPDATE\\s+(?:${tables})\\s+SET\\b`, "i");
    const drizzleCall = new RegExp(`\\.(?:from|insert|update|delete)\\(\\s*(?:${drizzle})\\s*[),]`);
    for (const f of files) {
      const text = fs.readFileSync(path.join(dir, f), "utf8");
      expect(sqlText.test(text), `${f}: Progress SQL text`).toBe(false);
      expect(updateText.test(text), `${f}: Progress UPDATE text`).toBe(false);
      expect(drizzleCall.test(text), `${f}: Drizzle Progress table call`).toBe(false);
    }
    for (const f of ["progress-fence.ts", "topic-reference-census.ts", "topic-concept-worksheet.ts"]) {
      const text = fs.readFileSync(path.join(dir, f), "utf8");
      expect(/from\s+["'](?:postgres|pg|drizzle-orm[^"']*|@\/db[^"']*|@pglite[^"']*)["']/.test(text), `${f}: DB client import`).toBe(false);
      expect(/process\.env/.test(text), `${f}: environment read`).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// PostgreSQL 17 + real progress-api
// ---------------------------------------------------------------------------------------------------------------------

interface LiveStack {
  db: ProgressScratchDatabase;
  app: ProgressAppInstance;
  base: string;
}

const TOKEN = `w7n-drill-token-${randomUUID()}`;

async function startStack(prefix: string, userId: string): Promise<LiveStack> {
  const db = await createProgressScratchDatabase(prefix);
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN, { sub: userId, email: "w7n-drill@kpss.test", role: "authenticated" });
  const app = createProgressApp({
    config: { port: 0, environment: "test", serviceName: `kpss-progress-${prefix}` },
    verifier,
    repositories: createPostgresProgressRepositories(db.sql),
  });
  const { port } = await app.server.listen(0, "127.0.0.1");
  return { db, app, base: `http://127.0.0.1:${port}` };
}

async function api(stack: LiveStack, method: string, route: string, body?: unknown): Promise<{ status: number; json: unknown }> {
  const res = await fetch(`${stack.base}${route}`, {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

/** The drill learner's rows: two sessions, a wrong answer (+ its yanlis item), a completed topic (+ its konu item). */
async function seedLearner(stack: LiveStack): Promise<void> {
  for (const body of [
    { subjectId: "turkce", topicId: "sozcukte-anlam", questionCount: 10, correct: 7, wrong: 2, blank: 1 },
    { subjectId: "matematik", topicId: "rasyonel-sayilar", questionCount: 4, correct: 2, wrong: 2, blank: 0, source: "deneme" },
  ]) {
    expect((await api(stack, "POST", "/v1/study-sessions", body)).status).toBeLessThan(300);
  }
  const wa = await api(stack, "POST", "/v1/wrong-answers", {
    subjectId: "turkce", topicId: "sozcukte-anlam", mistakeReason: "dikkatsizlik", correctReasoning: "kok anlam", tags: ["a"],
  });
  expect(wa.status).toBeLessThan(300);
  expect((await api(stack, "POST", "/v1/progress/topics/sozcukte-anlam/complete")).status).toBeLessThan(300);
}

async function counts(sql: postgres.Sql): Promise<Record<string, number>> {
  const [row] = await sql<Record<string, number>[]>`
    SELECT (SELECT count(*)::int FROM study_sessions) AS study_sessions,
           (SELECT count(*)::int FROM wrong_answers) AS wrong_answers,
           (SELECT count(*)::int FROM sr_items) AS sr_items,
           (SELECT count(*)::int FROM sr_reviews) AS sr_reviews,
           (SELECT count(*)::int FROM user_topic_progress) AS user_topic_progress,
           (SELECT count(*)::int FROM domain_outbox) AS domain_outbox`;
  return row;
}

describe.skipIf(!W7_LIVE_PG_REQUIRED)("W7-N progress fence drill — PostgreSQL 17 + real progress-api", () => {
  const userId = randomUUID();
  let stack: LiveStack;
  let other: LiveStack;
  const tokenFile = path.join(os.tmpdir(), `w7n-drill-${randomUUID()}.token`);
  const verifyArgs = (s: () => LiveStack, dbUrl?: () => string) => () => [
    "--progress-db-url", dbUrl ? dbUrl() : s().db.url, "--progress-api-url", s().base, "--token-file", tokenFile, "--request-timeout-ms", "15000",
  ];

  beforeAll(async () => {
    fs.writeFileSync(tokenFile, TOKEN);
    [stack, other] = await Promise.all([startStack("w7n_fence", userId), startStack("w7n_fence_other", userId)]);
    await seedLearner(stack);
    await seedLearner(other);
  }, 180_000);

  afterAll(async () => {
    fs.rmSync(tokenFile, { force: true });
    await Promise.allSettled([stack?.app.close(), other?.app.close()]);
    await Promise.allSettled([stack?.db.drop(), other?.db.drop()]);
  });

  it("before the fence: verify is NOT_FENCED and runs no route probe (it would really write)", async () => {
    const before = await counts(stack.db.sql);
    const run = await runVerifyCli(verifyArgs(() => stack)());
    expect(run.verdict).toBe("NOT_FENCED");
    expect(run.exitCode).toBe(1);
    const report = JSON.parse(run.output);
    expect(report.routeProbesRun).toBe(false);
    expect(report.dbProbes.every((p: { outcome: string }) => p.outcome === "ACCEPTED")).toBe(true);
    expect(await counts(stack.db.sql)).toEqual(before);
  }, 60_000);

  it("a lock timeout during the fence rolls the whole change back; verify then gives an explicit NOT_FENCED", async () => {
    // an open writer on the LAST fenced table: the first four triggers are created inside the transaction, then the
    // fifth CREATE TRIGGER waits for the lock and times out — nothing may remain
    const holder = await stack.db.sql.reserve();
    try {
      await holder`BEGIN`;
      await holder`INSERT INTO user_topic_progress (user_id, topic_id) VALUES (${randomUUID()}, 'paragraf')`;
      const run = await runFenceCli(["--progress-db-url", stack.db.url, "--lock-timeout-ms", "300"]);
      expect(run.exitCode, run.output).toBe(1);
      const report = JSON.parse(run.output);
      expect(report.outcome).toBe("NOT_APPLIED_TIMEOUT");
      expect(report.catalog.map((t: { state: string }) => t.state)).toEqual(Array(5).fill("TRIGGER_MISSING"));
    } finally {
      await holder`ROLLBACK`;
      holder.release();
    }
    const verify = await runVerifyCli(verifyArgs(() => stack)());
    expect(verify.verdict).toBe("NOT_FENCED");
    expect(JSON.parse(verify.output).reasons).toEqual(expect.arrayContaining(["CATALOG user_topic_progress: TRIGGER_MISSING"]));
  }, 60_000);

  it("fences: every write route errors, the probe raises, reads work, the outbox gets no row, verify says FENCED", async () => {
    const fence = await runFenceCli(["--progress-db-url", stack.db.url]);
    expect(fence.exitCode, fence.output).toBe(0);
    expect(JSON.parse(fence.output)).toMatchObject({ action: "FENCE", outcome: "APPLIED", expectedStateReached: true });

    const before = await counts(stack.db.sql);
    const verify = await runVerifyCli(verifyArgs(() => stack)());
    const report = JSON.parse(verify.output);
    expect(verify.verdict, verify.output).toBe("FENCED");
    expect(verify.exitCode).toBe(0);
    expect(report.apiDbBinding).toBe("MATCHED");
    expect(report.routeProbesRun).toBe(true);
    expect(report.dbProbes).toHaveLength(15);
    expect(report.dbProbes.every((p: { outcome: string }) => p.outcome === "RAISED_FENCE")).toBe(true);
    expect(report.routeProbes.map((p: { id: string }) => p.id)).toEqual(FENCE_ROUTE_PROBES.map((p) => p.id));
    for (const p of report.routeProbes as Array<{ id: string; outcome: string; status: number }>) {
      const expected = FENCE_ROUTE_PROBES.find((r) => r.id === p.id)!.expectation;
      expect(p, p.id).toMatchObject(expected === "MASKED_404" ? { outcome: "REJECTED_MASKED", status: 404 } : { outcome: "REJECTED_BY_FENCE", status: 500 });
    }
    // nothing changed: no row in any Learning table and no outbox row while fenced
    expect(await counts(stack.db.sql)).toEqual(before);

    // reads keep working while fenced
    for (const route of ["/v1/study-sessions", "/v1/wrong-answers", "/v1/reviews/due", "/v1/reviews/active-topic-ids", "/v1/progress/topics", "/v1/progress/overview", "/v1/progress/export"]) {
      expect((await api(stack, "GET", route)).status, route).toBe(200);
    }
    const sessions = (await api(stack, "GET", "/v1/study-sessions")).json as unknown[];
    expect(sessions).toHaveLength(2);
  }, 120_000);

  it("the fence fires for the table owner, under session_replication_role = replica, and on TRUNCATE", async () => {
    const owner = postgres(stack.db.url, { max: 1, onnotice: () => undefined });
    try {
      const [{ is_owner }] = await owner<{ is_owner: boolean }[]>`
        SELECT pg_get_userbyid(c.relowner) = current_user AS is_owner FROM pg_class c WHERE c.oid = 'study_sessions'::regclass`;
      expect(is_owner).toBe(true);
      await expect(owner`INSERT INTO study_sessions (user_id, subject_id, topic_id) VALUES (${userId}, 'turkce', 'paragraf')`).rejects.toThrow(/LEARNING_AUTHORITY_MOVED/);
      await expect(owner.begin(async (tx) => {
        await tx`SET LOCAL session_replication_role = replica`;
        await tx`DELETE FROM sr_reviews`;
      })).rejects.toThrow(/LEARNING_AUTHORITY_MOVED/);
      await expect(owner`TRUNCATE sr_reviews`).rejects.toThrow(/LEARNING_AUTHORITY_MOVED/);
      await expect(owner`UPDATE user_topic_progress SET mastery_score = mastery_score`).rejects.toThrow(/LEARNING_AUTHORITY_MOVED/);
    } finally {
      await owner.end({ timeout: 5 });
    }
  }, 60_000);

  it("FENCED needs BOTH negatives: a fenced database behind a service that serves another database is NOT_FENCED, with no write sent", async () => {
    const otherBefore = await counts(other.db.sql);
    const stackBefore = await counts(stack.db.sql);
    const run = await runVerifyCli(verifyArgs(() => other, () => stack.db.url)());
    const report = JSON.parse(run.output);
    expect(run.verdict).toBe("NOT_FENCED");
    expect(report.dbProbes.every((p: { outcome: string }) => p.outcome === "RAISED_FENCE")).toBe(true);
    // the read-only binding check sees the API's rows are not in the fenced database: no route probe is sent
    expect(report.apiDbBinding).toBe("MISMATCH");
    expect(report.routeProbesRun).toBe(false);
    expect(report.routeProbes.every((p: { outcome: string }) => p.outcome === "NOT_RUN")).toBe(true);
    expect(report.reasons).toEqual(expect.arrayContaining(["API_DB_BINDING: MISMATCH"]));
    expect(await counts(other.db.sql)).toEqual(otherBefore); // the unfenced service received no write
    expect(await counts(stack.db.sql)).toEqual(stackBefore);
  }, 120_000);

  it("a partial fence (one trigger dropped) is NOT_FENCED and runs no route probe; re-fencing restores it", async () => {
    await stack.db.sql.unsafe("DROP TRIGGER learning_authority_moved_fence ON sr_reviews");
    const partial = JSON.parse((await runVerifyCli(verifyArgs(() => stack)())).output);
    expect(partial.verdict).toBe("NOT_FENCED");
    expect(partial.routeProbesRun).toBe(false);
    expect(partial.reasons).toEqual(expect.arrayContaining(["CATALOG sr_reviews: TRIGGER_MISSING", "DB_PROBE sr_reviews INSERT: ACCEPTED"]));
    expect((await runFenceCli(["--progress-db-url", stack.db.url])).exitCode).toBe(0);
    expect((await runVerifyCli(verifyArgs(() => stack)())).verdict).toBe("FENCED");
  }, 120_000);

  it("--unfence (confirmed local pre-authority drill) restores writes; verify is NOT_FENCED again", async () => {
    const run = await runFenceCli(["--progress-db-url", stack.db.url, "--unfence", "--confirm-local-pre-authority-drill"]);
    expect(run.exitCode, run.output).toBe(0);
    const report = JSON.parse(run.output);
    expect(report).toMatchObject({ action: "UNFENCE", outcome: "APPLIED", expectedStateReached: true });
    expect(report.notice).toContain("NOT the §M17.4 rollback");
    const before = await counts(stack.db.sql);
    const created = await api(stack, "POST", "/v1/study-sessions", { subjectId: "tarih", topicId: "islamiyet-oncesi-turk-tarihi", questionCount: 1, correct: 1, wrong: 0, blank: 0 });
    expect(created.status).toBeLessThan(300);
    const after = await counts(stack.db.sql);
    expect(after.study_sessions).toBe(before.study_sessions + 1);
    expect(after.domain_outbox).toBeGreaterThan(before.domain_outbox);
    const [{ n }] = await stack.db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'learning_authority_moved_fence'`;
    expect(n).toBe(0);
    expect((await runVerifyCli(verifyArgs(() => stack)())).verdict).toBe("NOT_FENCED");
  }, 60_000);
});
