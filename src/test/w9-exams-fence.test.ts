/**
 * W9-N (WAVE9_EXECUTION_BRIEF §4 "W9-N", §3.6) — the local exams-api writer fence drill.
 *
 * PostgreSQL 17 + the REAL exams-api (its HTTP app over the Postgres repository, listening on loopback):
 *  - fenced: each of the 4 writers (`createExam`, `updateExam`, `importBackup`, `deleteExam`), given input that really
 *    writes, fails — through the repository with a rejection carrying `ASSESSMENT_AUTHORITY_MOVED`, through its route
 *    with HTTP 500 — with no row, outbox or stream change; every read route answers identically;
 *  - idempotent re-fence: running `--fence` when already fenced succeeds and preserves the fence;
 *  - fenced catch-up: `assessment.exam.changed` rows in `domain_outbox` committed BEFORE the fence drain through the
 *    real Node outbox relay (`relayDrainOnce` in `services/exams-api/src/events/outbox-relay.ts`) into
 *    `PostgresEventBackbone` while fenced, and `domain_outbox` and `exams_stream` stay writable;
 *  - `verify-exams-fence` says `FENCED` only with BOTH negatives (a fenced database behind a service serving another
 *    database is `NOT_FENCED` with no write sent; a partial fence is `NOT_FENCED`);
 *  - a lock timeout during the fence rolls the whole change back (all three tables or none);
 *  - unfenced: the same 4 writes succeed; `--unfence` refuses after the Spring-write marker.
 *
 * Plus, always: the verdict / classification rules, the route list pinned against the registered exams-api write
 * routes, and the placement gate (no Exams SQL text, no Drizzle Exams table call, no DB client and no `process.env` in
 * `src/lib/migration/assessment/*`).
 *
 * The database half runs on the W9 live lane only (`W9_LIVE_PG_REQUIRED=1 W9_EXAMS_LIVE_PG_URL=<PG17 admin URL>`,
 * W9-B's `support/w9-live-pg-lane.ts`; T11 — unset -> that describe is skipped, which is evidence of nothing; set -> a
 * missing or unusable lane FAILS). Synthetic learners and tokens only.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import {
  ASSESSMENT_AUTHORITY_MOVED,
  CATCH_UP_TABLES,
  DB_PROBE_OPERATIONS,
  EXPECTED_ROUTE_OUTCOMES,
  EXAMS_WRITERS,
  FENCED_EXAMS_TABLES,
  FENCE_ROUTE_PROBES,
  FENCE_TRIGGER_TGTYPE,
  PRE_AUTHORITY_DRILL_NOTICE,
  assessApiDbBinding,
  assessFenceCatalog,
  classifyDbProbe,
  classifyFenceChangeFailure,
  classifyRouteProbe,
  decideFenceVerdict,
  decideUnfence,
  formatFenceReport,
  isUnfencedCatalog,
  sameFootprint,
  shouldStopRouteProbes,
  type DbFootprint,
  type FenceCatalogRow,
  type RouteProbeOutcome,
} from "@/lib/migration/assessment/exams-fence";
import { FENCE_USAGE, runFenceCli } from "../../scripts/assessment/fence-exams-writer";
import {
  VERIFY_USAGE,
  assertLoopbackApiUrl,
  buildRouteRequest,
  exportBindingInput,
  runRouteProbes,
  runVerifyCli,
} from "../../scripts/assessment/verify-exams-fence";
import { readDbFootprint } from "../../scripts/assessment/lib/exams-fence-sql";
import {
  createExamsScratchDatabase,
  W9_EXAMS_LIVE_PG_URL,
  W9_LIVE_PG_REQUIRED,
  type ExamsScratchDatabase,
} from "../../services/exams-api/src/__tests__/support/w9-live-pg-lane";
import { createExamsApp, type ExamsAppInstance } from "../../services/exams-api/src/app";
import { PostgresExamsRepository } from "../../services/exams-api/src/adapters/postgres-exams-repository";
import { relayDrainOnce } from "../../services/exams-api/src/events/outbox-relay";
import { PostgresEventBackbone } from "../../services/exams-api/src/events/postgres-event-backbone";
import { runEventBackboneMigrations } from "../../services/exams-api/src/events/backbone-migrate";

const REPO = path.resolve(__dirname, "../..");

function scratchDbUrl(db: ExamsScratchDatabase): string {
  const u = new URL(W9_EXAMS_LIVE_PG_URL!);
  u.pathname = `/${db.name}`;
  return u.toString();
}

// ---------------------------------------------------------------------------------------------------------------------
// pure rules (always run)
// ---------------------------------------------------------------------------------------------------------------------

const catalogRows = (): FenceCatalogRow[] => [
  ...FENCED_EXAMS_TABLES.map((table) => ({
    table,
    relationExists: true,
    triggerPresent: true,
    enabled: "A",
    tgtype: FENCE_TRIGGER_TGTYPE,
    functionName: "assessment_authority_moved_fence",
  })),
  ...CATCH_UP_TABLES.map((table) => ({
    table,
    relationExists: true,
    triggerPresent: false,
    enabled: null,
    tgtype: null,
    functionName: null,
  })),
];
const raisedProbes = () =>
  FENCED_EXAMS_TABLES.flatMap((table) => DB_PROBE_OPERATIONS.map((operation) => ({ table, operation, outcome: "RAISED_FENCE" as const })));
const rejectedRoutes = (): Array<{ id: string; outcome: RouteProbeOutcome }> =>
  FENCE_ROUTE_PROBES.map((p) => ({ id: p.id, outcome: "REJECTED_BY_FENCE" }));
const FOOTPRINT: DbFootprint = {
  examRows: 1,
  subjectResultRows: 2,
  topicResultRows: 1,
  examDigest: "e",
  subjectResultDigest: "s",
  topicResultDigest: "t",
  newOutboxRows: 0,
  examsStreamSum: 1,
};

describe("W9-N exams fence — verdict and classification rules", () => {
  it("fences exactly the three business tables; the two catch-up tables must stay writable", () => {
    expect([...FENCED_EXAMS_TABLES]).toEqual(["exams", "exam_subject_results", "exam_topic_results"]);
    expect([...CATCH_UP_TABLES]).toEqual(["domain_outbox", "exams_stream"]);
    const catalog = assessFenceCatalog(catalogRows());
    expect(catalog.complete).toBe(true);
    const over = assessFenceCatalog(catalogRows().map((r) => (r.table === "domain_outbox" ? { ...r, triggerPresent: true } : r)));
    expect(over.complete).toBe(false);
    expect(decideFenceVerdict({ binding: "MATCHED", catalog: over, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() }).reasons).toEqual([
      "CATCH_UP domain_outbox: OVER_FENCED",
    ]);
    const streamOver = assessFenceCatalog(catalogRows().map((r) => (r.table === "exams_stream" ? { ...r, triggerPresent: true } : r)));
    expect(streamOver.complete).toBe(false);
    expect(decideFenceVerdict({ binding: "MATCHED", catalog: streamOver, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() }).reasons).toEqual([
      "CATCH_UP exams_stream: OVER_FENCED",
    ]);
    // absent catch-up table is reported, not a failure
    expect(assessFenceCatalog(catalogRows().filter((r) => r.table !== "exams_stream")).complete).toBe(true);
    expect(isUnfencedCatalog(assessFenceCatalog(catalogRows()))).toBe(false);
    expect(isUnfencedCatalog(assessFenceCatalog(catalogRows().map((r) => ({ ...r, triggerPresent: false }))))).toBe(true);
  });

  it("FENCED only when the catalog is complete AND every DB probe raised AND every route failed as expected", () => {
    const catalog = assessFenceCatalog(catalogRows());
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() })).toEqual({
      verdict: "FENCED",
      reasons: [],
    });
    const routesAccepted = rejectedRoutes().map((r, i) => (i === 0 ? { ...r, outcome: "WRITE_ACCEPTED" as const } : r));
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes(), routeProbes: routesAccepted }).verdict).toBe("NOT_FENCED");
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes(), routeProbes: rejectedRoutes().slice(1) }).verdict).toBe("NOT_FENCED");
    const oneAccepted = raisedProbes().map((p, i) => (i === 4 ? { ...p, outcome: "ACCEPTED" as const } : p));
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: oneAccepted, routeProbes: rejectedRoutes() }).verdict).toBe("NOT_FENCED");
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes().slice(1), routeProbes: rejectedRoutes() }).verdict).toBe("NOT_FENCED");
    const partial = assessFenceCatalog(catalogRows().map((r) => (r.table === "exam_topic_results" ? { ...r, triggerPresent: false } : r)));
    expect(decideFenceVerdict({ binding: "MATCHED", catalog: partial, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() }).reasons).toEqual([
      "CATALOG exam_topic_results: TRIGGER_MISSING",
    ]);
    expect(decideFenceVerdict({ binding: "MATCHED", catalog: null, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() }).verdict).toBe("NOT_FENCED");
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes(), routeProbes: rejectedRoutes(), errors: ["x"] }).verdict).toBe(
      "NOT_FENCED",
    );
    for (const outcome of ["TIMEOUT", "UNEXPECTED_ERROR"] as const) {
      const probes = raisedProbes().map((p, i) => (i === 0 ? { ...p, outcome } : p));
      expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: probes, routeProbes: rejectedRoutes() }).verdict).toBe("NOT_FENCED");
    }
    for (const outcome of ["AMBIGUOUS_TRANSPORT", "NO_TARGET", "STATE_CHANGED", "UNEXPECTED_REJECTION", "NOT_RUN"] as const) {
      const routes = rejectedRoutes().map((r, i) => (i === 1 ? { ...r, outcome } : r));
      expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes(), routeProbes: routes }).verdict).toBe("NOT_FENCED");
    }
    for (const binding of ["MISMATCH", "UNPROVEN", "NOT_CHECKED"] as const) {
      expect(decideFenceVerdict({ binding, catalog, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() })).toEqual({
        verdict: "NOT_FENCED",
        reasons: [`API_DB_BINDING: ${binding}`],
      });
    }
  });

  it("classifies catalog rows, DB probes, route probes, bindings, footprints, failed changes and the --unfence rule", () => {
    const states = assessFenceCatalog([
      {
        table: "exams",
        relationExists: true,
        triggerPresent: true,
        enabled: "O",
        tgtype: FENCE_TRIGGER_TGTYPE,
        functionName: "assessment_authority_moved_fence",
      },
      {
        table: "exam_subject_results",
        relationExists: true,
        triggerPresent: true,
        enabled: "A",
        tgtype: FENCE_TRIGGER_TGTYPE | 1,
        functionName: "assessment_authority_moved_fence",
      },
    ]).tables.map((t) => t.state);
    expect(states).toEqual(["TRIGGER_NOT_ALWAYS_ENABLED", "TRIGGER_WRONG_SHAPE", "TABLE_MISSING"]);
    expect(assessFenceCatalog([]).tables.map((t) => t.state)).toEqual(["TABLE_MISSING", "TABLE_MISSING", "TABLE_MISSING"]);

    expect(classifyDbProbe({ table: "exams", operation: "INSERT", kind: "accepted" })).toBe("ACCEPTED");
    expect(
      classifyDbProbe({ table: "exams", operation: "INSERT", kind: "error", sqlState: "P0001", message: "ASSESSMENT_AUTHORITY_MOVED: INSERT on exams" }),
    ).toBe("RAISED_FENCE");
    expect(classifyDbProbe({ table: "exams", operation: "INSERT", kind: "error", sqlState: "55P03", message: "lock timeout" })).toBe("TIMEOUT");
    expect(classifyDbProbe({ table: "exams", operation: "INSERT", kind: "error", sqlState: "23503", message: "fk" })).toBe("UNEXPECTED_ERROR");

    const create = FENCE_ROUTE_PROBES.find((p) => p.id === "exam.create")!;
    const del = FENCE_ROUTE_PROBES.find((p) => p.id === "exam.delete")!;
    const body = '{"code":"INTERNAL_ERROR","message":"ASSESSMENT_AUTHORITY_MOVED: INSERT on exams is fenced"}';
    expect(classifyRouteProbe(create, { id: create.id, kind: "response", status: 500, body, stateUnchanged: true })).toBe("REJECTED_BY_FENCE");
    expect(classifyRouteProbe(create, { id: create.id, kind: "response", status: 400, body, stateUnchanged: true })).toBe("UNEXPECTED_REJECTION");
    expect(classifyRouteProbe(create, { id: create.id, kind: "response", status: 500, body: "{}", stateUnchanged: true })).toBe("UNEXPECTED_REJECTION");
    expect(classifyRouteProbe(del, { id: del.id, kind: "response", status: 404, body: "{}", stateUnchanged: true })).toBe("UNEXPECTED_REJECTION");
    expect(classifyRouteProbe(create, { id: create.id, kind: "response", status: 200, body: "{}", stateUnchanged: true })).toBe("WRITE_ACCEPTED");
    expect(classifyRouteProbe(create, { id: create.id, kind: "response", status: 500, body, stateUnchanged: false })).toBe("STATE_CHANGED");
    expect(classifyRouteProbe(create, { id: create.id, kind: "response", status: 500, body, stateUnchanged: null })).toBe("STATE_CHANGED");
    expect(classifyRouteProbe(create, { id: create.id, kind: "transport_failure", reason: "timeout" })).toBe("AMBIGUOUS_TRANSPORT");
    expect(classifyRouteProbe(del, { id: del.id, kind: "no_target" })).toBe("NO_TARGET");
    expect([...EXPECTED_ROUTE_OUTCOMES]).toEqual(["REJECTED_BY_FENCE"]);
    for (const outcome of ["WRITE_ACCEPTED", "STATE_CHANGED", "UNEXPECTED_REJECTION", "AMBIGUOUS_TRANSPORT", "NO_TARGET", "NOT_RUN"] as const) {
      expect(shouldStopRouteProbes(outcome), outcome).toBe(true);
    }

    const base = {
      exportedRows: { exams: 1, exam_subject_results: 2, exam_topic_results: 1 },
      exportedIds: 4,
      foundIds: 4,
      owners: 1,
      ownerRows: { exams: 1, exam_subject_results: 2, exam_topic_results: 1 },
    };
    expect(assessApiDbBinding(base)).toBe("MATCHED");
    expect(assessApiDbBinding(null)).toBe("UNPROVEN");
    expect(assessApiDbBinding({ ...base, exportedIds: 0, foundIds: 0 })).toBe("UNPROVEN");
    expect(assessApiDbBinding({ ...base, foundIds: 3 })).toBe("MISMATCH");
    expect(assessApiDbBinding({ ...base, owners: 2, ownerRows: null })).toBe("MISMATCH");
    expect(assessApiDbBinding({ ...base, ownerRows: { exams: 1, exam_subject_results: 3, exam_topic_results: 1 } })).toBe("MISMATCH");

    expect(sameFootprint(FOOTPRINT, { ...FOOTPRINT })).toBe(true);
    for (const k of Object.keys(FOOTPRINT) as Array<keyof DbFootprint>) {
      const changed = { ...FOOTPRINT, [k]: typeof FOOTPRINT[k] === "number" ? (FOOTPRINT[k] as number) + 1 : "x" };
      expect(sameFootprint(FOOTPRINT, changed as DbFootprint), k).toBe(false);
    }
    expect(sameFootprint(null, FOOTPRINT)).toBe(false);

    expect(classifyFenceChangeFailure("55P03", false)).toBe("NOT_APPLIED_TIMEOUT");
    expect(classifyFenceChangeFailure("57014", false)).toBe("NOT_APPLIED_TIMEOUT");
    expect(classifyFenceChangeFailure(null, true)).toBe("STATE_UNKNOWN");
    expect(classifyFenceChangeFailure("42501", false)).toBe("NOT_APPLIED_ERROR");

    expect(decideUnfence({ markerTablePresent: false, markerRows: 0 })).toBe("PROCEED");
    expect(decideUnfence({ markerTablePresent: true, markerRows: 0 })).toBe("PROCEED");
    expect(decideUnfence({ markerTablePresent: true, markerRows: 1 })).toBe("REFUSE_SPRING_WRITE_MARKER");
  });

  it("probes every exams-api write route and all 4 writers (pinned against the registered routes)", () => {
    const routesDir = path.join(REPO, "services/exams-api/src/routes");
    const registered = new Set<string>();
    for (const file of fs.readdirSync(routesDir).filter((f) => f.endsWith(".ts"))) {
      const text = fs.readFileSync(path.join(routesDir, file), "utf8");
      for (const m of text.matchAll(/server\.(post|put|patch|delete)\(\s*"([^"]+)"/g)) {
        registered.add(`${m[1].toUpperCase()} ${m[2]}`);
      }
    }
    expect(new Set(FENCE_ROUTE_PROBES.map((p) => `${p.method} ${p.path}`))).toEqual(registered);
    expect(new Set(FENCE_ROUTE_PROBES.map((p) => p.writer))).toEqual(new Set(EXAMS_WRITERS));
    expect(new Set(FENCE_ROUTE_PROBES.map((p) => p.id)).size).toBe(FENCE_ROUTE_PROBES.length);
    // the non-mutating 0-row update probe comes first; delete comes last
    expect(FENCE_ROUTE_PROBES[0].id).toBe("exam.update");
    expect(FENCE_ROUTE_PROBES[FENCE_ROUTE_PROBES.length - 1].id).toBe("exam.delete");
  });

  it("builds a probe for each route from an export, and NO_TARGET when the learner lacks exams", () => {
    const drill = {
      exams: [
        {
          id: "e1",
          date: "2026-07-15",
          name: "Deneme 1",
          publisher: null,
          type: "genel_deneme",
          durationMin: 130,
          totalQuestions: 120,
          note: null,
          createdAt: "2026-07-15T10:00:00.000Z",
          updatedAt: "2026-07-15T10:00:00.000Z",
        },
      ],
      examSubjectResults: [
        {
          id: "s1",
          examId: "e1",
          subjectId: "turkce",
          correct: 20,
          wrong: 4,
          blank: 6,
          net: 19,
          createdAt: "2026-07-15T10:00:00.000Z",
          updatedAt: "2026-07-15T10:00:00.000Z",
        },
      ],
      examTopicResults: [],
    };
    const requests = Object.fromEntries(FENCE_ROUTE_PROBES.map((p) => [p.id, buildRouteRequest(p, drill)]));
    expect(requests["exam.update"]).toEqual({
      path: "/v1/exams/00000000-0000-4000-8000-000000000001",
      body: {
        name: "W9-N fence drill probe",
        type: "genel_deneme",
        totalQuestions: 1,
        subjectResults: [{ subjectId: "turkce", correct: 1, wrong: 0, blank: 0 }],
      },
    });
    expect(requests["exam.create"]).toEqual({
      path: "/v1/exams",
      body: {
        date: "2026-07-15",
        name: "W9-N fence drill probe",
        type: "genel_deneme",
        totalQuestions: 1,
        subjectResults: [{ subjectId: "turkce", correct: 1, wrong: 0, blank: 0 }],
      },
    });
    expect(requests["exam.import"]).toEqual({ path: "/v1/exams/import", body: drill });
    expect(requests["exam.delete"]).toEqual({ path: "/v1/exams/e1" });

    expect(exportBindingInput(drill)).toEqual({
      ids: { examIds: ["e1"], subjectResultIds: ["s1"], topicResultIds: [] },
      exportedRows: { exams: 1, exam_subject_results: 1, exam_topic_results: 0 },
    });

    const empty = { exams: [], examSubjectResults: [], examTopicResults: [] };
    expect(buildRouteRequest(FENCE_ROUTE_PROBES.find((p) => p.id === "exam.import")!, empty)).toBeNull();
    expect(buildRouteRequest(FENCE_ROUTE_PROBES.find((p) => p.id === "exam.delete")!, empty)).toBeNull();
  });

  it("a service that accepts the first write receives no further probe (stop at the first unexpected outcome)", async () => {
    const writes: string[] = [];
    const state = { exams: [{ id: "e1" }], examSubjectResults: [], examTopicResults: [] };
    const server = http.createServer((req, res) => {
      if (req.method === "GET") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ...state, exportedAt: new Date().toISOString() }));
        return;
      }
      writes.push(`${req.method} ${req.url}`);
      req.resume();
      res.writeHead(200, { "content-type": "application/json" });
      res.end('{"success":true}');
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const options = {
        examsDbUrl: "unused",
        examsApiUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
        token: "t",
        requestTimeoutMs: 5_000,
      };
      const results = await runRouteProbes(options, {
        drill: { data: state as never, fingerprint: "x" },
        footprint: async () => FOOTPRINT,
      });
      expect(writes).toEqual(["PUT /v1/exams/00000000-0000-4000-8000-000000000001"]);
      expect(results.map((r) => r.outcome)).toEqual(["WRITE_ACCEPTED", ...Array(FENCE_ROUTE_PROBES.length - 1).fill("NOT_RUN")]);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("help and reports carry the pre-authority notice; reports never print an identifier; URLs are loopback / local only", async () => {
    for (const text of [FENCE_USAGE, VERIFY_USAGE, PRE_AUTHORITY_DRILL_NOTICE]) {
      expect(text).toContain("LOCAL PRE-AUTHORITY DRILL ONLY");
      expect(text).toContain("NOT the cutover rollback");
      expect(text).toContain("§M36");
      expect(text).toContain("W9-EXT-CUTOVER");
      expect(text).toContain("Spring-write marker");
    }
    expect(() => formatFenceReport({ x: randomUUID() })).toThrow(/identifier/);
    expect(assertLoopbackApiUrl("http://127.0.0.1:3007")).toBe("http://127.0.0.1:3007");
    for (const bad of ["https://127.0.0.1:1", "http://exams.example.com", "http://127.0.0.1:1/v1", "http://u:p@127.0.0.1:1"]) {
      expect(() => assertLoopbackApiUrl(bad)).toThrow(/refused/);
    }
    const remote = await runFenceCli(["--exams-db-url", "postgres://u:secret@exams.example.com:5432/e", "--fence"]);
    expect(remote.exitCode).toBe(2);
    expect(remote.output).not.toContain("secret");
    const local = "postgres://u:p@127.0.0.1:1/e";
    expect((await runFenceCli(["--exams-db-url", local])).exitCode).toBe(2);
    expect((await runFenceCli(["--exams-db-url", local, "--fence", "--unfence"])).exitCode).toBe(2);
    expect((await runFenceCli(["--exams-db-url", local, "--unfence"])).exitCode).toBe(2);
    expect((await runFenceCli(["--exams-db-url", local, "--record-spring-write-marker"])).exitCode).toBe(2);
    expect((await runFenceCli(["--bogus"])).exitCode).toBe(2);
    const tokenFile = path.join(os.tmpdir(), `w9n-token-${randomUUID()}`);
    fs.writeFileSync(tokenFile, "t");
    try {
      expect(
        (await runVerifyCli(["--exams-db-url", "postgres://u:p@db.example.com/e", "--exams-api-url", "http://127.0.0.1:1", "--token-file", tokenFile]))
          .exitCode,
      ).toBe(2);
      expect(
        (await runVerifyCli(["--exams-db-url", local, "--exams-api-url", "http://10.0.0.1:1", "--token-file", tokenFile])).exitCode,
      ).toBe(2);
      expect((await runVerifyCli(["--exams-db-url", local, "--exams-api-url", "http://127.0.0.1:1"])).exitCode).toBe(2);
    } finally {
      fs.rmSync(tokenFile, { force: true });
    }
  });

  it("placement gate: src/lib/migration/assessment/* holds no Exams SQL text, no Drizzle Exams table call, no DB client, no env read", () => {
    const dir = path.join(REPO, "src/lib/migration/assessment");
    const mine = ["exams-fence.ts", "exams-census.ts"];
    expect(fs.readdirSync(dir)).toEqual(expect.arrayContaining(mine));
    const sqlOps = ["exams", "exam_subject_results", "exam_topic_results", "domain_outbox", "exams_stream"].flatMap((t) => [
      new RegExp(`\\bFROM\\s+${t}\\b`, "i"),
      new RegExp(`\\bJOIN\\s+${t}\\b`, "i"),
      new RegExp(`\\bINSERT\\s+INTO\\s+${t}\\b`, "i"),
      new RegExp(`\\bUPDATE\\s+${t}\\s+SET\\b`, "i"),
      new RegExp(`\\bDELETE\\s+FROM\\s+${t}\\b`, "i"),
      new RegExp(`\\bINTO\\s+${t}\\b`, "i"),
    ]);
    const drizzleOps = ["exams", "examSubjectResults", "examTopicResults"].flatMap((t) =>
      ["from", "insert", "update", "delete"].map((op) => new RegExp(`\\.${op}\\(\\s*${t}\\s*[),]`)),
    );
    for (const f of mine) {
      const text = fs.readFileSync(path.join(dir, f), "utf8");
      for (const p of [...sqlOps, ...drizzleOps]) expect(p.test(text), `${f}: ${p}`).toBe(false);
      expect(/from\s+["'](?:postgres|pg|drizzle-orm[^"']*|@\/db[^"']*|@pglite[^"']*)["']/.test(text), `${f}: DB client import`).toBe(false);
      expect(/process\.env/.test(text), `${f}: environment read`).toBe(false);
    }
    for (const f of ["fence-exams-writer.ts", "verify-exams-fence.ts", "exams-census.ts", "lib/exams-fence-sql.ts", "lib/exams-census-sql.ts"]) {
      const text = fs.readFileSync(path.join(REPO, "scripts/assessment", f), "utf8");
      expect(/process\.env/.test(text), `${f}: environment read`).toBe(false);
      expect(/[A-Z_]*DATABASE_URL/.test(text), `${f}: governed DB variable`).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// PostgreSQL 17 + real exams-api
// ---------------------------------------------------------------------------------------------------------------------

const CRED: Record<string, string> = {
  core: "synthetic-w9n-core-to-exams-credential",
  "read-api": "synthetic-w9n-read-api-to-exams-credential",
  "platform-preparation": "synthetic-w9n-platform-preparation-to-exams-credential",
  "platform-assessment": "synthetic-w9n-platform-assessment-to-exams-credential",
};
const TOKEN_A = `w9n-drill-${randomUUID()}`;
const TOKEN_G = `w9n-import-${randomUUID()}`;

interface Fixture {
  readonly a: string;
  readonly g: string;
  readonly exam1: string;
  readonly subjectId: string;
  readonly topicId: string;
  readonly importBody: { exams: unknown[]; examSubjectResults: unknown[]; examTopicResults: unknown[] };
}

describe.skipIf(!W9_LIVE_PG_REQUIRED)("W9-N exams fence drill — PostgreSQL 17 + real exams-api", () => {
  let db: ExamsScratchDatabase;
  let other: ExamsScratchDatabase;
  let backboneDb: ExamsScratchDatabase;
  let app: ExamsAppInstance;
  let base: string;
  let fx: Fixture;
  const tokenFile = path.join(os.tmpdir(), `w9n-drill-${randomUUID()}.token`);
  const verifyArgs = (dbUrl?: string) => [
    "--exams-db-url",
    dbUrl ?? scratchDbUrl(db),
    "--exams-api-url",
    base,
    "--token-file",
    tokenFile,
    "--request-timeout-ms",
    "15000",
  ];
  let readsBefore: Record<string, unknown>;

  const repo = () => new PostgresExamsRepository(db.sql);

  async function api(
    token: string | null,
    method: string,
    route: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<{ status: number; json: unknown; text: string }> {
    const res = await fetch(`${base}${route}`, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, json, text };
  }

  async function footprint(): Promise<unknown> {
    const fp = await readDbFootprint(db.sql, "-infinity");
    const [extra] = await db.sql<{ outbox: number; stream_rows: number }[]>`
      SELECT (SELECT count(*)::int FROM domain_outbox) AS outbox,
             (SELECT count(*)::int FROM exams_stream) AS stream_rows`;
    return { ...fp, ...extra };
  }

  async function reads(): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {};
    for (const route of ["/v1/exams", `/v1/exams/${fx.exam1}`, "/v1/exams/export"]) {
      const r = await api(TOKEN_A, "GET", route);
      expect(r.status, route).toBe(200);
      if (route === "/v1/exams/export") {
        const { exportedAt: _ignored, ...rest } = r.json as Record<string, unknown>;
        void _ignored;
        out[route] = rest;
      } else {
        out[route] = r.json;
      }
    }
    const trend = await api(
      null,
      "GET",
      `/v1/internal/exams/trend-inputs?userId=${fx.a}`,
      undefined,
      createServiceAuthHeaders({ callerId: "core", credential: CRED.core }),
    );
    expect(trend.status, trend.text).toBe(200);
    out.trend = trend.json;

    const ai = await api(
      null,
      "GET",
      `/v1/internal/exams/ai-context?userId=${fx.a}&limit=5`,
      undefined,
      createServiceAuthHeaders({ callerId: "core", credential: CRED.core }),
    );
    expect(ai.status, ai.text).toBe(200);
    out.ai = ai.json;

    const snapshot = await api(
      null,
      "GET",
      `/v1/internal/exams/snapshot?userId=${fx.a}&limit=10`,
      undefined,
      createServiceAuthHeaders({ callerId: "read-api", credential: CRED["read-api"] }),
    );
    expect(snapshot.status, snapshot.text).toBe(200);
    out.snapshot = snapshot.json;

    const evidence = await api(
      null,
      "GET",
      `/v1/internal/exams/learner-state-evidence?limit=10`,
      undefined,
      createServiceAuthHeaders({ callerId: "platform-preparation", credential: CRED["platform-preparation"] }),
    );
    expect(evidence.status, evidence.text).toBe(200);
    out.evidence = evidence.json;

    const baseline = await api(
      null,
      "GET",
      `/v1/internal/exams/historical-results-baseline?limit=10`,
      undefined,
      createServiceAuthHeaders({ callerId: "platform-assessment", credential: CRED["platform-assessment"] }),
    );
    expect(baseline.status, baseline.text).toBe(200);
    out.baseline = baseline.json;
    return out;
  }

  const writers = (): Array<{ writer: string; run: () => Promise<unknown> }> => [
    {
      writer: "updateExam",
      run: () =>
        repo().updateExam(fx.a, fx.exam1, {
          name: "Updated Deneme",
          type: "genel_deneme",
          totalQuestions: 120,
          subjectResults: [{ subjectId: fx.subjectId, correct: 25, wrong: 2, blank: 3 }],
          topicResults: [{ topicId: fx.topicId, correctCount: 5, wrongCount: 1, blankCount: 0 }],
        }),
    },
    {
      writer: "createExam",
      run: () =>
        repo().createExam(fx.a, {
          date: "2026-07-16",
          name: "New Deneme",
          type: "genel_deneme",
          totalQuestions: 30,
          subjectResults: [{ subjectId: fx.subjectId, correct: 20, wrong: 4, blank: 6 }],
          topicResults: [{ topicId: fx.topicId, correctCount: 4, wrongCount: 1, blankCount: 1 }],
        }),
    },
    {
      writer: "importBackup",
      run: () => repo().importBackup(fx.g, fx.importBody as never),
    },
    {
      writer: "deleteExam",
      run: () => repo().deleteExam(fx.a, fx.exam1),
    },
  ];

  const routeWrites = (): Array<{ writer: string; token: string; method: string; route: string; body?: unknown }> => [
    {
      writer: "updateExam",
      token: TOKEN_A,
      method: "PUT",
      route: `/v1/exams/${fx.exam1}`,
      body: {
        name: "Updated Deneme",
        type: "genel_deneme",
        totalQuestions: 120,
        subjectResults: [{ subjectId: fx.subjectId, correct: 25, wrong: 2, blank: 3 }],
      },
    },
    {
      writer: "createExam",
      token: TOKEN_A,
      method: "POST",
      route: "/v1/exams",
      body: {
        date: "2026-07-16",
        name: "New Deneme",
        type: "genel_deneme",
        totalQuestions: 30,
        subjectResults: [{ subjectId: fx.subjectId, correct: 20, wrong: 4, blank: 6 }],
      },
    },
    {
      writer: "importBackup",
      token: TOKEN_G,
      method: "PUT",
      route: "/v1/exams/import",
      body: fx.importBody,
    },
    {
      writer: "deleteExam",
      token: TOKEN_A,
      method: "DELETE",
      route: `/v1/exams/${fx.exam1}`,
    },
  ];

  beforeAll(async () => {
    fs.writeFileSync(tokenFile, TOKEN_A);
    [db, other, backboneDb] = await Promise.all([
      createExamsScratchDatabase("w9n_fence", 10),
      createExamsScratchDatabase("w9n_fence_other", 2),
      createExamsScratchDatabase("w9n_fence_bb", 2),
    ]);
    await runEventBackboneMigrations(backboneDb.sql);

    const a = randomUUID();
    const g = randomUUID();
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(TOKEN_A, { sub: a, email: "w9n-drill@kpss.test", role: "authenticated" });
    verifier.registerMockToken(TOKEN_G, { sub: g, email: "w9n-import@kpss.test", role: "authenticated" });
    app = createExamsApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-exams-w9n-fence",
        serviceAuthCallersJson: JSON.stringify(CRED),
      },
      verifier,
      sql: db.sql,
    });
    base = `http://127.0.0.1:${(await app.server.listen(0, "127.0.0.1")).port}`;

    const subjectId = randomUUID();
    const topicId = randomUUID();
    const r = new PostgresExamsRepository(db.sql);
    const created = await r.createExam(a, {
      date: "2026-07-15",
      name: "W9-N Drill Deneme",
      type: "genel_deneme",
      totalQuestions: 120,
      subjectResults: [{ subjectId, correct: 20, wrong: 4, blank: 6 }],
      topicResults: [{ topicId, correctCount: 5, wrongCount: 1, blankCount: 0 }],
    });
    const importExamId = randomUUID();
    fx = {
      a,
      g,
      exam1: created.id,
      subjectId,
      topicId,
      importBody: {
        exams: [
          {
            id: importExamId,
            date: "2026-07-14",
            name: "W9-N Import Deneme",
            publisher: null,
            type: "genel_deneme",
            durationMin: 130,
            totalQuestions: 120,
            note: null,
            createdAt: "2026-07-14T10:00:00.000000Z",
            updatedAt: "2026-07-14T10:00:00.000000Z",
          },
        ],
        examSubjectResults: [
          {
            id: randomUUID(),
            examId: importExamId,
            subjectId,
            correct: 15,
            wrong: 5,
            blank: 10,
            createdAt: "2026-07-14T10:00:00.000Z",
            updatedAt: "2026-07-14T10:00:00.000Z",
          },
        ],
        examTopicResults: [
          {
            id: randomUUID(),
            examId: importExamId,
            topicId,
            correctCount: 3,
            wrongCount: 1,
            blankCount: 1,
            createdAt: "2026-07-14T10:00:00.000Z",
            updatedAt: "2026-07-14T10:00:00.000Z",
          },
        ],
      },
    };
    readsBefore = await reads();
  }, 180_000);

  afterAll(async () => {
    fs.rmSync(tokenFile, { force: true });
    await app?.close();
    await Promise.allSettled([db?.drop(), other?.drop(), backboneDb?.drop()]);
  });

  it("before the fence: verify is NOT_FENCED and runs no route probe (it would really write)", async () => {
    const before = await footprint();
    const run = await runVerifyCli(verifyArgs());
    expect(run.verdict).toBe("NOT_FENCED");
    expect(run.exitCode).toBe(1);
    const report = JSON.parse(run.output);
    expect(report.routeProbesRun).toBe(false);
    expect(report.dbProbes).toHaveLength(9);
    expect(report.dbProbes.every((p: { outcome: string }) => p.outcome === "ACCEPTED")).toBe(true);
    expect(await footprint()).toEqual(before);
  }, 60_000);

  it("a lock timeout during the fence rolls the whole change back (all three tables or none)", async () => {
    const holder = await db.sql.reserve();
    try {
      await holder`BEGIN`;
      await holder`LOCK TABLE exam_topic_results IN ROW EXCLUSIVE MODE`;
      const run = await runFenceCli(["--exams-db-url", scratchDbUrl(db), "--fence", "--lock-timeout-ms", "300"]);
      expect(run.exitCode, run.output).toBe(1);
      const report = JSON.parse(run.output);
      expect(report.outcome).toBe("NOT_APPLIED_TIMEOUT");
      expect(report.catalog.map((t: { state: string }) => t.state)).toEqual(["TRIGGER_MISSING", "TRIGGER_MISSING", "TRIGGER_MISSING"]);
    } finally {
      await holder`ROLLBACK`;
      holder.release();
    }
  }, 60_000);

  it("fenced (and idempotent re-fence): each of the 4 writers rejects with ASSESSMENT_AUTHORITY_MOVED and changes nothing", async () => {
    const fence = await runFenceCli(["--exams-db-url", scratchDbUrl(db), "--fence"]);
    expect(fence.exitCode, fence.output).toBe(0);
    const report = JSON.parse(fence.output);
    expect(report).toMatchObject({ action: "FENCE", outcome: "APPLIED", expectedStateReached: true, springWriteMarker: "ABSENT" });
    expect(report.catchUpTables.map((t: { state: string }) => t.state)).toEqual(["WRITABLE", "WRITABLE"]);

    // idempotent re-fence
    const refence = await runFenceCli(["--exams-db-url", scratchDbUrl(db), "--fence"]);
    expect(refence.exitCode, refence.output).toBe(0);
    expect(JSON.parse(refence.output)).toMatchObject({ action: "FENCE", outcome: "APPLIED", expectedStateReached: true });

    const before = await footprint();
    const ws = writers();
    expect(ws.map((w) => w.writer)).toEqual([...EXAMS_WRITERS]);
    for (const w of ws) {
      await expect(w.run(), w.writer).rejects.toThrow(new RegExp(ASSESSMENT_AUTHORITY_MOVED));
      expect(await footprint(), w.writer).toEqual(before);
    }
  }, 60_000);

  it("fenced: each write route fails (500) and reads answer identically", async () => {
    const before = await footprint();
    for (const w of routeWrites()) {
      const res = await api(w.token, w.method, w.route, w.body);
      expect(res.status, `${w.writer}: ${res.text}`).toBe(500);
      expect(res.text, w.writer).toContain(ASSESSMENT_AUTHORITY_MOVED);
      expect(await footprint(), w.writer).toEqual(before);
    }
    expect(await reads()).toEqual(readsBefore);
  }, 60_000);

  it("verify says FENCED: all 9 DB probes raise, the API is bound, every route probe fails as expected, nothing changes", async () => {
    const before = await footprint();
    const run = await runVerifyCli(verifyArgs());
    const report = JSON.parse(run.output);
    expect(run.verdict, run.output).toBe("FENCED");
    expect(run.exitCode).toBe(0);
    expect(report.apiDbBinding).toBe("MATCHED");
    expect(report.routeProbesRun).toBe(true);
    expect(report.dbProbes).toHaveLength(9);
    expect(report.dbProbes.every((p: { outcome: string }) => p.outcome === "RAISED_FENCE")).toBe(true);
    expect(report.routeProbes.map((p: { id: string }) => p.id)).toEqual(FENCE_ROUTE_PROBES.map((p) => p.id));
    for (const p of report.routeProbes as Array<{ id: string; outcome: string; status: number }>) {
      expect(p, p.id).toEqual({ id: p.id, outcome: "REJECTED_BY_FENCE", status: 500 });
    }
    for (const v of [fx.a, fx.g, fx.exam1, fx.subjectId, fx.topicId]) expect(run.output).not.toContain(v);
    expect(await footprint()).toEqual(before);
  }, 120_000);

  it("fenced catch-up: pre-fence outbox rows drain through the Node relay; domain_outbox and exams_stream stay writable", async () => {
    const [{ pending }] = await db.sql<{ pending: number }[]>`SELECT count(*)::int AS pending FROM domain_outbox WHERE processed_at IS NULL`;
    expect(pending).toBeGreaterThan(0);
    const backbone = new PostgresEventBackbone(backboneDb.sql);
    const totals = { claimed: 0, published: 0, failed: 0, rejected: 0 };
    for (let i = 0; i < 100; i++) {
      const r = await relayDrainOnce(db.sql, backbone, { batchSize: 200 });
      totals.claimed += r.claimed;
      totals.published += r.published;
      totals.failed += r.failed;
      totals.rejected += r.rejectedBySourceAuthority;
      if (r.claimed === 0 || r.failed > 0) break;
    }
    expect(totals).toEqual({ claimed: pending, published: pending, failed: 0, rejected: 0 });
    const [{ unprocessed }] = await db.sql<{ unprocessed: number }[]>`SELECT count(*)::int AS unprocessed FROM domain_outbox WHERE processed_at IS NULL`;
    expect(unprocessed).toBe(0);
    const [{ n }] = await backboneDb.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM event_backbone.messages`;
    expect(n).toBe(pending);

    await expect(
      db.sql.begin(async (tx) => {
        await tx`UPDATE exams_stream SET last_sequence = last_sequence`;
        throw new Error("rollback");
      }),
    ).rejects.toThrow(/^rollback$/);
    await expect(db.sql`UPDATE exams SET name = name WHERE false`).rejects.toThrow(new RegExp(ASSESSMENT_AUTHORITY_MOVED));
  }, 120_000);

  it("the fence fires for the table owner, under session_replication_role = replica, and on TRUNCATE", async () => {
    const owner = postgres(scratchDbUrl(db), { max: 1, onnotice: () => undefined });
    try {
      const [{ is_owner }] = await owner<{ is_owner: boolean }[]>`
        SELECT pg_get_userbyid(c.relowner) = current_user AS is_owner FROM pg_class c WHERE c.oid = 'exams'::regclass`;
      expect(is_owner).toBe(true);
      await expect(owner`DELETE FROM exams WHERE false`).rejects.toThrow(new RegExp(ASSESSMENT_AUTHORITY_MOVED));
      await expect(
        owner.begin(async (tx) => {
          await tx`SET LOCAL session_replication_role = replica`;
          await tx`UPDATE exam_subject_results SET correct = correct`;
        }),
      ).rejects.toThrow(new RegExp(ASSESSMENT_AUTHORITY_MOVED));
      await expect(owner`TRUNCATE exam_topic_results`).rejects.toThrow(new RegExp(ASSESSMENT_AUTHORITY_MOVED));
    } finally {
      await owner.end({ timeout: 5 });
    }
  }, 60_000);

  it("FENCED needs BOTH negatives: a fenced database behind a service that serves another database is NOT_FENCED, with no write sent", async () => {
    expect((await runFenceCli(["--exams-db-url", scratchDbUrl(other), "--fence"])).exitCode).toBe(0);
    const before = await footprint();
    const run = await runVerifyCli(verifyArgs(scratchDbUrl(other)));
    const report = JSON.parse(run.output);
    expect(run.verdict).toBe("NOT_FENCED");
    expect(report.dbProbes.every((p: { outcome: string }) => p.outcome === "RAISED_FENCE")).toBe(true);
    expect(report.apiDbBinding).toBe("MISMATCH");
    expect(report.routeProbesRun).toBe(false);
    expect(report.routeProbes.every((p: { outcome: string }) => p.outcome === "NOT_RUN")).toBe(true);
    expect(await footprint()).toEqual(before);
  }, 120_000);

  it("a partial fence (one trigger dropped) is NOT_FENCED and runs no route probe; re-fencing restores FENCED", async () => {
    await db.sql.unsafe("DROP TRIGGER assessment_authority_moved_fence ON exam_subject_results");
    const partial = JSON.parse((await runVerifyCli(verifyArgs())).output);
    expect(partial.verdict).toBe("NOT_FENCED");
    expect(partial.routeProbesRun).toBe(false);
    expect(partial.reasons).toEqual(
      expect.arrayContaining(["CATALOG exam_subject_results: TRIGGER_MISSING", "DB_PROBE exam_subject_results INSERT: ACCEPTED"]),
    );
    expect((await runFenceCli(["--exams-db-url", scratchDbUrl(db), "--fence"])).exitCode).toBe(0);
    expect((await runVerifyCli(verifyArgs())).verdict).toBe("FENCED");
  }, 120_000);

  it("unfenced (confirmed local pre-authority drill): the same 4 writes succeed and really write", async () => {
    const run = await runFenceCli(["--exams-db-url", scratchDbUrl(db), "--unfence", "--confirm-local-pre-authority-drill"]);
    expect(run.exitCode, run.output).toBe(0);
    const report = JSON.parse(run.output);
    expect(report).toMatchObject({ action: "UNFENCE", outcome: "APPLIED", expectedStateReached: true });
    expect(report.notice).toContain("NOT the cutover rollback");
    for (const w of writers()) {
      const before = (await footprint()) as Record<string, unknown>;
      await w.run();
      const after = (await footprint()) as Record<string, unknown>;
      expect(
        after.examDigest !== before.examDigest ||
          after.subjectResultDigest !== before.subjectResultDigest ||
          after.topicResultDigest !== before.topicResultDigest,
        `${w.writer} wrote no row`,
      ).toBe(true);
      expect(after.outbox as number, `${w.writer} emitted nothing`).toBeGreaterThan(before.outbox as number);
    }
    const [{ n }] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'assessment_authority_moved_fence'`;
    expect(n).toBe(0);
    expect((await runVerifyCli(verifyArgs())).verdict).toBe("NOT_FENCED");
  }, 120_000);

  it("--unfence refuses after the Spring-write marker: nothing is removed and writes stay fenced", async () => {
    expect((await runFenceCli(["--exams-db-url", scratchDbUrl(db), "--fence"])).exitCode).toBe(0);
    const marker = await runFenceCli([
      "--exams-db-url",
      scratchDbUrl(db),
      "--record-spring-write-marker",
      "--confirm-spring-accepted-authoritative-write",
    ]);
    expect(marker.exitCode, marker.output).toBe(0);
    expect(JSON.parse(marker.output)).toMatchObject({
      action: "RECORD_SPRING_WRITE_MARKER",
      outcome: "APPLIED",
      springWriteMarker: "PRESENT",
    });
    const refused = await runFenceCli(["--exams-db-url", scratchDbUrl(db), "--unfence", "--confirm-local-pre-authority-drill"]);
    expect(refused.exitCode, refused.output).toBe(2);
    const report = JSON.parse(refused.output);
    expect(report).toMatchObject({
      action: "UNFENCE",
      outcome: "REFUSED_SPRING_WRITE_MARKER",
      expectedStateReached: false,
      springWriteMarker: "PRESENT",
    });
    expect(report.catalog.map((t: { state: string }) => t.state)).toEqual(["FENCED", "FENCED", "FENCED"]);
    await expect(
      repo().createExam(fx.a, {
        date: "2026-07-17",
        name: "Still fenced",
        type: "genel_deneme",
        totalQuestions: 30,
        subjectResults: [{ subjectId: fx.subjectId, correct: 1, wrong: 0, blank: 0 }],
      }),
    ).rejects.toThrow(new RegExp(ASSESSMENT_AUTHORITY_MOVED));
  }, 60_000);
});
