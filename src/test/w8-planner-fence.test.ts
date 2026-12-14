/**
 * W8-N (WAVE8_EXECUTION_BRIEF §4 "W8-N", §3.6 item 4) — the local planner-api writer fence drill.
 *
 * PostgreSQL 17 + the REAL planner-api (its HTTP app over the Postgres repository, listening on loopback):
 *  - fenced: each of the 8 writers, given input that really writes, fails — through the repository with a rejection
 *    carrying `PLANNER_AUTHORITY_MOVED`, through its route with a non-2xx status — with no row, outbox or stream
 *    change; GET, snapshot and baseline answer identically; the cron's carryover and seal calls (the production
 *    `PlannerServiceClient` system calls) fail closed;
 *  - fenced catch-up: `planner.day.changed` rows and Planner facts committed BEFORE the fence are drained by the Node
 *    relay (rows marked processed) while fenced, and the platform delivery table, both stream tables and the outbox
 *    stay writable;
 *  - fenced catch-up, platform half: W8-T's REAL planner platform relay (`platformRelayDrainOnce` in
 *    `services/planner-api/src/events/platform-outbox-relay.ts`, the WAVE7 T5 analog) drains every fact committed
 *    before the fence into `platform_event_backbone` and writes its delivery rows while fenced. No stand-in: while
 *    W8-T's module is absent this test FAILS with `PENDING W8-T` (W8-N is PARTIAL until it is bound; §3 commit order
 *    T final -> N);
 *  - `verify-planner-fence` says FENCED only with BOTH negatives (a fenced database behind a service that serves
 *    another database is NOT_FENCED with no write sent; a partial fence is NOT_FENCED);
 *  - a lock timeout during the fence rolls the whole change back;
 *  - unfenced: the same 8 writes succeed; `--unfence` refuses after the Spring-write marker.
 *
 * Plus, always: the verdict / classification rules, the route list pinned against the registered planner-api write
 * routes, and the placement gate (no Planner SQL text, no Drizzle Planner table call and no DB client in
 * `src/lib/migration/planner/*`).
 *
 * The database half runs on the W8 live lane only (`W8_LIVE_PG_REQUIRED=1 W8_PLANNER_LIVE_PG_URL=<PG17 admin URL>`,
 * W8-B's `support/w8-live-pg-lane.ts`; T17 — unset → that describe is skipped, which is evidence of nothing; set → a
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
  CATCH_UP_TABLES,
  DB_PROBE_OPERATIONS,
  EXPECTED_ROUTE_OUTCOMES,
  FENCED_PLANNER_TABLES,
  FENCE_ROUTE_PROBES,
  FENCE_TRIGGER_TGTYPE,
  PLANNER_WRITERS,
  PRE_AUTHORITY_DRILL_NOTICE,
  SERVICE_ONLY_WRITE_ROUTES,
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
} from "@/lib/migration/planner/planner-fence";
import { PlannerServiceClient } from "@/lib/api-edge/planner-client";
import { FENCE_USAGE, runFenceCli } from "../../scripts/planner/fence-planner-writer";
import { VERIFY_USAGE, assertLoopbackApiUrl, buildRouteRequest, runRouteProbes, runVerifyCli } from "../../scripts/planner/verify-planner-fence";
import { readDbFootprint } from "../../scripts/planner/lib/planner-fence-sql";
import {
  createPlannerScratchDatabase,
  W8_LIVE_PG_REQUIRED,
  type PlannerScratchDatabase,
} from "../../services/planner-api/src/__tests__/support/w8-live-pg-lane";
import { createPlannerApp, type PlannerAppInstance } from "../../services/planner-api/src/app";
import { PostgresPlannerRepository } from "../../services/planner-api/src/adapters/postgres-planner-repository";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../../services/planner-api/src/adapters/providers";
import { MockPlannerClock } from "../../services/planner-api/src/domain/clock";
import { PLANNER_PROGRAM_DAY_STATE_CHANGED_EVENT_TYPE, PLANNER_TASK_STATE_CHANGED_EVENT_TYPE } from "@kpss/contracts";
import { PLANNER_BASELINE_PATH } from "../../services/planner-api/src/routes/planner-baseline";
import { relayDrainOnce } from "../../services/planner-api/src/events/outbox-relay";
import { PostgresEventBackbone } from "../../services/planner-api/src/events/postgres-event-backbone";
import { runEventBackboneMigrations } from "../../services/planner-api/src/events/backbone-migrate";

const REPO = path.resolve(__dirname, "../..");

/** Load a repo module at run time by its repo-relative path (no static import: the module may not exist yet). */
async function importRepoModule(rel: string): Promise<Record<string, unknown>> {
  const abs = path.join(REPO, rel);
  if (!fs.existsSync(abs)) throw new Error(`MODULE_ABSENT ${rel}`);
  return (await import(/* @vite-ignore */ abs.split(path.sep).join("/"))) as Record<string, unknown>;
}

/** W8-T's planner platform relay (brief §2 T5, §4 W8-T), bound by the WAVE7 T5 progress-api analog's export names. */
const W8T_PLATFORM_RELAY_MODULE = "services/planner-api/src/events/platform-outbox-relay.ts";
interface W8tPlatformRelayPass {
  busy: boolean;
  selected: number;
  published: number;
  alreadyPresent: number;
  delivered: number;
  rejected: number;
  conflicts: number;
  failures: unknown[];
}
interface W8tPlatformRelay {
  readonly PLATFORM_RELAY_EVENT_TYPES: readonly string[];
  readonly platformRelayDrainOnce: (plannerSql: postgres.Sql, platformSql: postgres.Sql, options?: { batchSize?: number }) => Promise<W8tPlatformRelayPass>;
}
async function loadW8tPlatformRelay(): Promise<W8tPlatformRelay> {
  let mod: Record<string, unknown>;
  try {
    mod = await importRepoModule(W8T_PLATFORM_RELAY_MODULE);
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("MODULE_ABSENT")) {
      throw new Error(
        `PENDING W8-T: ${W8T_PLATFORM_RELAY_MODULE} does not exist, so the brief §4 W8-N "drained by the platform relay (delivery rows written) while fenced" proof is NOT met; W8-N stays PARTIAL until W8-T's relay is in the tree`,
      );
    }
    throw err;
  }
  if (typeof mod.platformRelayDrainOnce !== "function" || !Array.isArray(mod.PLATFORM_RELAY_EVENT_TYPES)) {
    throw new Error(
      `W8-T binding: ${W8T_PLATFORM_RELAY_MODULE} must export platformRelayDrainOnce(plannerSql, platformSql, options) and PLATFORM_RELAY_EVENT_TYPES (the WAVE7 T5 analog); re-bind this test to its real exports`,
    );
  }
  return mod as unknown as W8tPlatformRelay;
}

/** The Spring platform-foundation `PostgresEventBackbone.ensureSchema()` DDL (as in the W7-T live test), verbatim. */
async function ensurePlatformBackboneSchema(sql: postgres.Sql): Promise<void> {
  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS platform_event_backbone (
      event_id           UUID PRIMARY KEY,
      event_type         TEXT NOT NULL,
      canonical_envelope TEXT NOT NULL,
      envelope           JSONB NOT NULL,
      published_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await sql.unsafe("ALTER TABLE platform_event_backbone ADD COLUMN IF NOT EXISTS append_xid xid8");
  await sql.unsafe("UPDATE platform_event_backbone SET append_xid = pg_current_xact_id() WHERE append_xid IS NULL");
  await sql.unsafe("ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET DEFAULT pg_current_xact_id()");
  await sql.unsafe("ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET NOT NULL");
  await sql.unsafe("CREATE INDEX IF NOT EXISTS idx_platform_event_backbone_type_append_xid ON platform_event_backbone (event_type, append_xid)");
  await sql.unsafe(
    "CREATE INDEX IF NOT EXISTS idx_platform_event_backbone_type_append_xid_event_id ON platform_event_backbone (event_type, append_xid, event_id)",
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// pure rules (always run)
// ---------------------------------------------------------------------------------------------------------------------

const catalogRows = (): FenceCatalogRow[] => [
  ...FENCED_PLANNER_TABLES.map((table) => ({ table, relationExists: true, triggerPresent: true, enabled: "A", tgtype: FENCE_TRIGGER_TGTYPE, functionName: "planner_authority_moved_fence" })),
  ...CATCH_UP_TABLES.map((table) => ({ table, relationExists: true, triggerPresent: false, enabled: null, tgtype: null, functionName: null })),
];
const raisedProbes = () =>
  FENCED_PLANNER_TABLES.flatMap((table) => DB_PROBE_OPERATIONS.map((operation) => ({ table, operation, outcome: "RAISED_FENCE" as const })));
const rejectedRoutes = (): Array<{ id: string; outcome: RouteProbeOutcome }> =>
  FENCE_ROUTE_PROBES.map((p) => ({ id: p.id, outcome: p.expectation === "MASKED_404" ? "REJECTED_MASKED" : "REJECTED_BY_FENCE" }));
const FOOTPRINT: DbFootprint = { dayRows: 1, taskRows: 1, dayDigest: "d", taskDigest: "t", newOutboxRows: 0, plannerStreamSum: 1, plannerFactStreamSum: 1 };

describe("W8-N planner fence — verdict and classification rules", () => {
  it("fences exactly the two business tables; the four catch-up tables must stay writable", () => {
    expect([...FENCED_PLANNER_TABLES]).toEqual(["program_days", "tasks"]);
    expect([...CATCH_UP_TABLES]).toEqual(["domain_outbox", "planner_stream", "planner_fact_stream", "domain_outbox_platform_delivery"]);
    const catalog = assessFenceCatalog(catalogRows());
    expect(catalog.complete).toBe(true);
    const over = assessFenceCatalog(catalogRows().map((r) => (r.table === "domain_outbox" ? { ...r, triggerPresent: true } : r)));
    expect(over.complete).toBe(false);
    expect(decideFenceVerdict({ binding: "MATCHED", catalog: over, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() }).reasons).toEqual(["CATCH_UP domain_outbox: OVER_FENCED"]);
    // an absent catch-up table (a database before W8-B's DDL) is reported, not a failure
    expect(assessFenceCatalog(catalogRows().filter((r) => r.table !== "planner_fact_stream")).complete).toBe(true);
    expect(isUnfencedCatalog(assessFenceCatalog(catalogRows()))).toBe(false);
    expect(isUnfencedCatalog(assessFenceCatalog(catalogRows().map((r) => ({ ...r, triggerPresent: false }))))).toBe(true);
  });

  it("FENCED only when the catalog is complete AND every DB probe raised AND every route failed as expected", () => {
    const catalog = assessFenceCatalog(catalogRows());
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() })).toEqual({ verdict: "FENCED", reasons: [] });
    const routesAccepted = rejectedRoutes().map((r, i) => (i === 0 ? { ...r, outcome: "WRITE_ACCEPTED" as const } : r));
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes(), routeProbes: routesAccepted }).verdict).toBe("NOT_FENCED");
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes(), routeProbes: rejectedRoutes().slice(1) }).verdict).toBe("NOT_FENCED");
    const oneAccepted = raisedProbes().map((p, i) => (i === 4 ? { ...p, outcome: "ACCEPTED" as const } : p));
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: oneAccepted, routeProbes: rejectedRoutes() }).verdict).toBe("NOT_FENCED");
    expect(decideFenceVerdict({ binding: "MATCHED", catalog, dbProbes: raisedProbes().slice(1), routeProbes: rejectedRoutes() }).verdict).toBe("NOT_FENCED");
    const partial = assessFenceCatalog(catalogRows().map((r) => (r.table === "tasks" ? { ...r, triggerPresent: false } : r)));
    expect(decideFenceVerdict({ binding: "MATCHED", catalog: partial, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() }).reasons).toEqual(["CATALOG tasks: TRIGGER_MISSING"]);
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
    for (const binding of ["MISMATCH", "UNPROVEN", "NOT_CHECKED"] as const) {
      expect(decideFenceVerdict({ binding, catalog, dbProbes: raisedProbes(), routeProbes: rejectedRoutes() })).toEqual({ verdict: "NOT_FENCED", reasons: [`API_DB_BINDING: ${binding}`] });
    }
  });

  it("classifies catalog rows, DB probes, route probes, bindings, footprints, failed changes and the --unfence rule", () => {
    const states = assessFenceCatalog([
      { table: "program_days", relationExists: true, triggerPresent: true, enabled: "O", tgtype: FENCE_TRIGGER_TGTYPE, functionName: "planner_authority_moved_fence" },
      { table: "tasks", relationExists: true, triggerPresent: true, enabled: "A", tgtype: FENCE_TRIGGER_TGTYPE | 1, functionName: "planner_authority_moved_fence" },
    ]).tables.map((t) => t.state);
    expect(states).toEqual(["TRIGGER_NOT_ALWAYS_ENABLED", "TRIGGER_WRONG_SHAPE"]);
    expect(assessFenceCatalog([]).tables.map((t) => t.state)).toEqual(["TABLE_MISSING", "TABLE_MISSING"]);

    expect(classifyDbProbe({ table: "tasks", operation: "INSERT", kind: "accepted" })).toBe("ACCEPTED");
    expect(classifyDbProbe({ table: "tasks", operation: "INSERT", kind: "error", sqlState: "P0001", message: "PLANNER_AUTHORITY_MOVED: INSERT on tasks" })).toBe("RAISED_FENCE");
    expect(classifyDbProbe({ table: "tasks", operation: "INSERT", kind: "error", sqlState: "55P03", message: "lock timeout" })).toBe("TIMEOUT");
    expect(classifyDbProbe({ table: "tasks", operation: "INSERT", kind: "error", sqlState: "23503", message: "fk" })).toBe("UNEXPECTED_ERROR");

    const seal = FENCE_ROUTE_PROBES.find((p) => p.id === "day.seal")!;
    const rest = FENCE_ROUTE_PROBES.find((p) => p.id === "day.rest")!;
    const status = FENCE_ROUTE_PROBES.find((p) => p.id === "task.status")!;
    const body = '{"code":"INTERNAL_ERROR","message":"PLANNER_AUTHORITY_MOVED: UPDATE on program_days is fenced"}';
    expect(classifyRouteProbe(seal, { id: seal.id, kind: "response", status: 500, body, stateUnchanged: true })).toBe("REJECTED_BY_FENCE");
    expect(classifyRouteProbe(seal, { id: seal.id, kind: "response", status: 400, body, stateUnchanged: true })).toBe("UNEXPECTED_REJECTION");
    expect(classifyRouteProbe(seal, { id: seal.id, kind: "response", status: 500, body: "{}", stateUnchanged: true })).toBe("UNEXPECTED_REJECTION");
    expect(classifyRouteProbe(rest, { id: rest.id, kind: "response", status: 400, body, stateUnchanged: true })).toBe("REJECTED_BY_FENCE");
    expect(classifyRouteProbe(seal, { id: seal.id, kind: "response", status: 200, body: "{}", stateUnchanged: true })).toBe("WRITE_ACCEPTED");
    expect(classifyRouteProbe(seal, { id: seal.id, kind: "response", status: 500, body, stateUnchanged: false })).toBe("STATE_CHANGED");
    expect(classifyRouteProbe(seal, { id: seal.id, kind: "response", status: 500, body, stateUnchanged: null })).toBe("STATE_CHANGED");
    expect(classifyRouteProbe(seal, { id: seal.id, kind: "transport_failure", reason: "timeout" })).toBe("AMBIGUOUS_TRANSPORT");
    expect(classifyRouteProbe(status, { id: status.id, kind: "response", status: 404, body: "{}", stateUnchanged: true })).toBe("REJECTED_MASKED");
    expect(classifyRouteProbe(status, { id: status.id, kind: "response", status: 500, body, stateUnchanged: true })).toBe("UNEXPECTED_REJECTION");
    expect(classifyRouteProbe(status, { id: status.id, kind: "no_target" })).toBe("NO_TARGET");
    expect([...EXPECTED_ROUTE_OUTCOMES].sort()).toEqual(["REJECTED_BY_FENCE", "REJECTED_MASKED"]);
    for (const outcome of ["WRITE_ACCEPTED", "STATE_CHANGED", "UNEXPECTED_REJECTION", "AMBIGUOUS_TRANSPORT", "NO_TARGET", "NOT_RUN"] as const) {
      expect(shouldStopRouteProbes(outcome), outcome).toBe(true);
    }

    const base = { exportedDays: 2, exportedTasks: 3, exportedIds: 5, foundIds: 5, owners: 1, ownerRows: { days: 2, tasks: 3 } };
    expect(assessApiDbBinding(base)).toBe("MATCHED");
    expect(assessApiDbBinding(null)).toBe("UNPROVEN");
    expect(assessApiDbBinding({ ...base, exportedIds: 0, foundIds: 0 })).toBe("UNPROVEN");
    expect(assessApiDbBinding({ ...base, foundIds: 4 })).toBe("MISMATCH");
    expect(assessApiDbBinding({ ...base, owners: 2, ownerRows: null })).toBe("MISMATCH");
    expect(assessApiDbBinding({ ...base, ownerRows: { days: 2, tasks: 4 } })).toBe("MISMATCH");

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

  it("probes every user-reachable planner-api write route and all 8 writers (pinned against the registered routes)", () => {
    const text = fs.readFileSync(path.join(REPO, "services/planner-api/src/routes/planner.ts"), "utf8");
    const registered = new Set<string>();
    for (const m of text.matchAll(/server\.(post|put|patch|delete)\(\s*"([^"]+)"/g)) registered.add(`${m[1].toUpperCase()} ${m[2]}`);
    for (const r of SERVICE_ONLY_WRITE_ROUTES) expect(registered.delete(r), r).toBe(true);
    expect(new Set(FENCE_ROUTE_PROBES.map((p) => `${p.method} ${p.path}`))).toEqual(registered);
    expect(new Set(FENCE_ROUTE_PROBES.map((p) => p.writer))).toEqual(new Set(PLANNER_WRITERS));
    expect(new Set(FENCE_ROUTE_PROBES.map((p) => p.id)).size).toBe(FENCE_ROUTE_PROBES.length);
    // the other route files register no write
    for (const file of fs.readdirSync(path.join(REPO, "services/planner-api/src/routes")).filter((f) => f.endsWith(".ts") && f !== "planner.ts")) {
      const other = fs.readFileSync(path.join(REPO, "services/planner-api/src/routes", file), "utf8");
      expect(/server\.(post|put|patch|delete)\(/.test(other), file).toBe(false);
    }
    // the probes that change nothing even unfenced come first
    expect(FENCE_ROUTE_PROBES.slice(0, 3).map((p) => p.id)).toEqual(["day.seal", "program.import", "task.status"]);
    expect(FENCE_ROUTE_PROBES.filter((p) => p.learner === "fresh").map((p) => p.id)).toEqual(["program.provision"]);
  });

  it("builds a probe for each route from an export, and NO_TARGET when the learner lacks it", () => {
    const t = (id: string, over: Record<string, unknown> = {}) => ({ id, type: "konu_calisma", status: "bekliyor", targetQuestions: null, cancelNote: null, carryCount: 0, ...over });
    const drill = {
      days: [
        { id: "d1", date: "2026-07-15", dayNumber: 1, isRestDay: false, tasks: [t("t1"), t("t2", { type: "soru_cozumu", status: "tamamlandi", targetQuestions: 30 })] },
        { id: "d2", date: "2026-07-16", dayNumber: 2, isRestDay: false, tasks: [t("t3")] },
      ],
    };
    const requests = Object.fromEntries(FENCE_ROUTE_PROBES.map((p) => [p.id, buildRouteRequest(p, drill, { days: [] })]));
    expect(requests).toEqual({
      "day.seal": { path: "/v1/internal/planner/closing/2000-01-01/seal", body: {} },
      "program.import": { path: "/v1/planner/import", body: { days: [drill.days[0]] } },
      "task.status": { path: "/v1/planner/tasks/t1/status", body: { status: "bekliyor" } },
      "task.reconcile": { path: "/v1/planner/tasks/reconcile", body: { taskIds: ["t2"] } },
      "task.append": { path: "/v1/planner/tasks/append", body: { type: "tekrar", title: "W8-N fence drill probe", date: "2026-07-15" } },
      "day.rest": { path: "/v1/planner/program-days/d1/rest", body: {} },
      "day.carryover": { path: "/v1/internal/planner/closing/2026-07-15/carryover", body: {} },
      "program.provision": { path: "/v1/planner/provisioning/ensure", body: { provisioningDate: "2026-07-15" } },
    });
    const empty = { days: [] };
    for (const p of FENCE_ROUTE_PROBES.filter((x) => x.id !== "day.seal")) {
      expect(buildRouteRequest(p, empty, drill), p.id).toBeNull(); // a fresh learner WITH days cannot be provisioned either
    }
  });

  it("a service that accepts the first write receives no further probe (stop at the first unexpected outcome)", async () => {
    const writes: string[] = [];
    const state = { userId: "u", days: [{ id: "d1", date: "2026-07-15", dayNumber: 1, isRestDay: false, tasks: [] }] };
    const server = http.createServer((req, res) => {
      if (req.method === "GET") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(state));
        return;
      }
      writes.push(`${req.method} ${req.url}`);
      req.resume();
      res.writeHead(200, { "content-type": "application/json" });
      res.end('{"sealed":false}');
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const options = { plannerDbUrl: "unused", plannerApiUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, token: "t", freshToken: "f", requestTimeoutMs: 5_000 };
      const snapshot = { data: state, fingerprint: "x" };
      const results = await runRouteProbes(options, { drill: snapshot, fresh: { data: { days: [] }, fingerprint: "y" }, footprint: async () => FOOTPRINT });
      expect(writes).toEqual(["POST /v1/internal/planner/closing/2000-01-01/seal"]);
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
      expect(text).toContain("W8-EXT-CUTOVER");
      expect(text).toContain("Spring-write marker");
    }
    expect(() => formatFenceReport({ x: randomUUID() })).toThrow(/identifier/);
    expect(assertLoopbackApiUrl("http://127.0.0.1:3009")).toBe("http://127.0.0.1:3009");
    for (const bad of ["https://127.0.0.1:1", "http://planner.example.com", "http://127.0.0.1:1/v1", "http://u:p@127.0.0.1:1"]) {
      expect(() => assertLoopbackApiUrl(bad)).toThrow(/refused/);
    }
    const remote = await runFenceCli(["--planner-db-url", "postgres://u:secret@planner.example.com:5432/p", "--fence"]);
    expect(remote.exitCode).toBe(2);
    expect(remote.output).not.toContain("secret");
    const local = "postgres://u:p@127.0.0.1:1/p";
    expect((await runFenceCli(["--planner-db-url", local])).exitCode).toBe(2); // no action
    expect((await runFenceCli(["--planner-db-url", local, "--fence", "--unfence"])).exitCode).toBe(2);
    expect((await runFenceCli(["--planner-db-url", local, "--unfence"])).exitCode).toBe(2);
    expect((await runFenceCli(["--planner-db-url", local, "--record-spring-write-marker"])).exitCode).toBe(2);
    expect((await runFenceCli(["--bogus"])).exitCode).toBe(2);
    const tokenFile = path.join(os.tmpdir(), `w8n-token-${randomUUID()}`);
    const freshFile = path.join(os.tmpdir(), `w8n-fresh-${randomUUID()}`);
    fs.writeFileSync(tokenFile, "t");
    fs.writeFileSync(freshFile, "f");
    try {
      expect((await runVerifyCli(["--planner-db-url", "postgres://u:p@db.example.com/p", "--planner-api-url", "http://127.0.0.1:1", "--token-file", tokenFile, "--fresh-token-file", freshFile])).exitCode).toBe(2);
      expect((await runVerifyCli(["--planner-db-url", local, "--planner-api-url", "http://10.0.0.1:1", "--token-file", tokenFile, "--fresh-token-file", freshFile])).exitCode).toBe(2);
      expect((await runVerifyCli(["--planner-db-url", local, "--planner-api-url", "http://127.0.0.1:1", "--token-file", tokenFile])).exitCode).toBe(2);
      expect((await runVerifyCli(["--planner-db-url", local, "--planner-api-url", "http://127.0.0.1:1", "--token-file", tokenFile, "--fresh-token-file", tokenFile])).exitCode).toBe(2);
    } finally {
      fs.rmSync(tokenFile, { force: true });
      fs.rmSync(freshFile, { force: true });
    }
  });

  it("the run-time module loader binds a real repo module and reports an absent one (used for W8-T's relay)", async () => {
    const mod = await importRepoModule("services/planner-api/src/events/outbox-relay.ts");
    expect(mod.relayDrainOnce).toBe(relayDrainOnce);
    await expect(importRepoModule("services/planner-api/src/events/w8n-no-such-module.ts")).rejects.toThrow(/^MODULE_ABSENT /);
  });

  it("placement gate: src/lib/migration/planner/* holds no Planner SQL text, no Drizzle Planner table call, no DB client, no env read", () => {
    const dir = path.join(REPO, "src/lib/migration/planner");
    const mine = ["planner-fence.ts", "carry-ledger-census.ts"];
    expect(fs.readdirSync(dir)).toEqual(expect.arrayContaining(mine));
    // the exact RAW_SQL / DRIZZLE_OP patterns of scripts/check-core-runtime-boundaries.ts for the planner domain
    const sqlOps = ["program_days", "tasks"].flatMap((t) => [
      new RegExp(`\\bFROM\\s+${t}\\b`, "i"),
      new RegExp(`\\bJOIN\\s+${t}\\b`, "i"),
      new RegExp(`\\bINSERT\\s+INTO\\s+${t}\\b`, "i"),
      new RegExp(`\\bUPDATE\\s+${t}\\s+SET\\b`, "i"),
      new RegExp(`\\bDELETE\\s+FROM\\s+${t}\\b`, "i"),
      new RegExp(`\\bINTO\\s+${t}\\b`, "i"),
    ]);
    const drizzleOps = ["programDays", "tasks"].flatMap((t) => ["from", "insert", "update", "delete"].map((op) => new RegExp(`\\.${op}\\(\\s*${t}\\s*[),]`)));
    for (const f of mine) {
      const text = fs.readFileSync(path.join(dir, f), "utf8");
      for (const p of [...sqlOps, ...drizzleOps]) expect(p.test(text), `${f}: ${p}`).toBe(false);
      expect(/from\s+["'](?:postgres|pg|drizzle-orm[^"']*|@\/db[^"']*|@pglite[^"']*)["']/.test(text), `${f}: DB client import`).toBe(false);
      expect(/process\.env/.test(text), `${f}: environment read`).toBe(false);
    }
    // the scripts read no governed DB variable: every URL is an argument
    for (const f of ["fence-planner-writer.ts", "verify-planner-fence.ts", "planner-carry-ledger-census.ts", "lib/planner-fence-sql.ts", "lib/carry-ledger-census-sql.ts"]) {
      const text = fs.readFileSync(path.join(REPO, "scripts/planner", f), "utf8");
      expect(/process\.env/.test(text), `${f}: environment read`).toBe(false);
      expect(/[A-Z_]*DATABASE_URL/.test(text), `${f}: governed DB variable`).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// PostgreSQL 17 + real planner-api
// ---------------------------------------------------------------------------------------------------------------------

const CRED: Record<string, string> = {
  core: "synthetic-w8n-core-to-planner-credential",
  "read-api": "synthetic-w8n-read-api-to-planner-credential",
  "platform-planner": "synthetic-w8n-platform-planner-credential",
};
const TOKEN_A = `w8n-drill-${randomUUID()}`;
const TOKEN_F = `w8n-fresh-${randomUUID()}`;
const TOKEN_G = `w8n-import-${randomUUID()}`;

interface Fixture {
  readonly a: string;
  readonly f: string;
  readonly g: string;
  readonly d1Task1: string;
  readonly d2Soru: string;
  readonly d3: string;
  readonly importDays: unknown[];
}

describe.skipIf(!W8_LIVE_PG_REQUIRED)("W8-N planner fence drill — PostgreSQL 17 + real planner-api", () => {
  let db: PlannerScratchDatabase;
  let other: PlannerScratchDatabase;
  let backboneDb: PlannerScratchDatabase;
  let app: PlannerAppInstance;
  let base: string;
  let fx: Fixture;
  const progress = new InMemoryPlannerProgressProvider();
  const curriculum = new CanonicalPlannerCurriculumProvider();
  const tokenFile = path.join(os.tmpdir(), `w8n-drill-${randomUUID()}.token`);
  const freshFile = path.join(os.tmpdir(), `w8n-fresh-${randomUUID()}.token`);
  const verifyArgs = (dbUrl?: string) => [
    "--planner-db-url", dbUrl ?? db.url, "--planner-api-url", base, "--token-file", tokenFile, "--fresh-token-file", freshFile, "--request-timeout-ms", "15000",
  ];
  let readsBefore: Record<string, unknown>;

  const repo = () => new PostgresPlannerRepository(db.sql);

  async function api(token: string | null, method: string, route: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: unknown; text: string }> {
    const res = await fetch(`${base}${route}`, {
      method,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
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

  /** The whole database: business digests, every outbox row (processed or not), both stream tables. */
  async function footprint(): Promise<unknown> {
    const fp = await readDbFootprint(db.sql, "-infinity");
    const [extra] = await db.sql<{ outbox: number; stream_rows: number; fact_rows: number }[]>`
      SELECT (SELECT count(*)::int FROM domain_outbox) AS outbox,
             (SELECT count(*)::int FROM planner_stream) AS stream_rows,
             (SELECT count(*)::int FROM planner_fact_stream) AS fact_rows`;
    return { ...fp, ...extra };
  }

  async function reads(): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {};
    for (const route of [
      "/v1/planner/program",
      "/v1/planner/program/1",
      "/v1/planner/today",
      "/v1/planner/export",
      "/v1/planner/day-states?through=2026-07-20",
      "/v1/planner/range-summary?from=2026-07-15&to=2026-07-20",
      "/v1/planner/range-tasks?from=2026-07-15&to=2026-07-20",
      "/v1/planner/carry-blocked-tasks",
      "/v1/planner/days/2026-07-15/metrics-input",
    ]) {
      const r = await api(TOKEN_A, "GET", route);
      expect(r.status, route).toBe(200);
      out[route] = r.json;
    }
    const snapshot = await api(null, "GET", `/v1/internal/planner/days/snapshot?userId=${fx.a}&limit=10`, undefined, createServiceAuthHeaders({ callerId: "read-api", credential: CRED["read-api"] }));
    expect(snapshot.status, snapshot.text).toBe(200);
    out.snapshot = snapshot.json;
    const baseline = await api(null, "GET", `${PLANNER_BASELINE_PATH}?limit=10`, undefined, createServiceAuthHeaders({ callerId: "platform-planner", credential: CRED["platform-planner"] }));
    expect(baseline.status, baseline.text).toBe(200);
    out.baseline = baseline.json;
    return out;
  }

  async function idOf(userId: string, date: string, sort: number): Promise<string> {
    const [row] = await db.sql<{ id: string }[]>`
      SELECT t.id::text AS id FROM tasks t JOIN program_days d ON d.id = t.program_day_id
       WHERE t.user_id = ${userId}::uuid AND d.date = ${date}::date AND t.sort_order = ${sort} AND t.carried_from_task_id IS NULL`;
    return row.id;
  }

  /** The 8 writers, each with input that really writes (proven by the unfenced run at the end). */
  const writers = (): Array<{ writer: string; run: () => Promise<unknown> }> => [
    { writer: "setTaskStatus", run: () => repo().setTaskStatus(fx.a, fx.d1Task1, { status: "tamamlandi" }) },
    { writer: "declareRestDay", run: () => repo().declareRestDay(fx.a, fx.d3) },
    { writer: "ensureProvisioned", run: () => repo().ensureProvisioned(fx.f, "2026-07-15", curriculum) },
    { writer: "carryOverPendingTasks", run: () => repo().carryOverPendingTasks(fx.a, "2026-07-15", progress) },
    { writer: "sealDay", run: () => repo().sealDay(fx.a, "2026-07-15") },
    { writer: "reconcileTasks", run: () => repo().reconcileTasks(fx.a, [fx.d2Soru], progress) },
    { writer: "appendTask", run: () => repo().appendTask(fx.a, "2026-07-16", { type: "tekrar", title: "W8-N append", date: "2026-07-16" }) },
    { writer: "importProgram", run: () => repo().importProgram(fx.g, fx.importDays as never) },
  ];

  /** The same 8 writes through their routes (expected status, acting learner). */
  const routeWrites = (): Array<{ writer: string; token: string; route: string; body: unknown; status: number }> => [
    { writer: "setTaskStatus", token: TOKEN_A, route: `/v1/planner/tasks/${fx.d1Task1}/status`, body: { status: "tamamlandi" }, status: 404 },
    { writer: "declareRestDay", token: TOKEN_A, route: `/v1/planner/program-days/${fx.d3}/rest`, body: {}, status: 400 },
    { writer: "ensureProvisioned", token: TOKEN_F, route: "/v1/planner/provisioning/ensure", body: { provisioningDate: "2026-07-15" }, status: 500 },
    { writer: "carryOverPendingTasks", token: TOKEN_A, route: "/v1/internal/planner/closing/2026-07-15/carryover", body: {}, status: 500 },
    { writer: "sealDay", token: TOKEN_A, route: "/v1/internal/planner/closing/2026-07-15/seal", body: {}, status: 500 },
    { writer: "reconcileTasks", token: TOKEN_A, route: "/v1/planner/tasks/reconcile", body: { taskIds: [fx.d2Soru] }, status: 500 },
    { writer: "appendTask", token: TOKEN_A, route: "/v1/planner/tasks/append", body: { type: "tekrar", title: "W8-N append", date: "2026-07-16" }, status: 400 },
    { writer: "importProgram", token: TOKEN_G, route: "/v1/planner/import", body: { days: fx.importDays }, status: 500 },
  ];

  beforeAll(async () => {
    fs.writeFileSync(tokenFile, TOKEN_A);
    fs.writeFileSync(freshFile, TOKEN_F);
    [db, other, backboneDb] = await Promise.all([
      createPlannerScratchDatabase("w8n_fence", 10),
      createPlannerScratchDatabase("w8n_fence_other", 2),
      createPlannerScratchDatabase("w8n_fence_bb", 2),
    ]);
    await runEventBackboneMigrations(backboneDb.sql);

    const a = randomUUID();
    const f = randomUUID();
    const g = randomUUID();
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(TOKEN_A, { sub: a, email: "w8n-drill@kpss.test", role: "authenticated" });
    verifier.registerMockToken(TOKEN_F, { sub: f, email: "w8n-fresh@kpss.test", role: "authenticated" });
    verifier.registerMockToken(TOKEN_G, { sub: g, email: "w8n-import@kpss.test", role: "authenticated" });
    app = createPlannerApp({
      config: { port: 0, environment: "test", serviceName: "kpss-planner-w8n-fence", serviceAuthCallersJson: JSON.stringify(CRED) },
      verifier,
      repository: new PostgresPlannerRepository(db.sql),
      dbClient: db.sql,
      clock: new MockPlannerClock("2026-07-16"),
      curriculumProvider: curriculum,
      progressProvider: progress,
      settingsProvider: new InMemoryPlannerSettingsProvider(),
    });
    base = `http://127.0.0.1:${(await app.server.listen(0, "127.0.0.1")).port}`;

    // the drill learner: a provisioned program; D2#4 (soru_cozumu, target 31) marked done with a progress total of 0,
    // so reconcile would reopen it
    const r = new PostgresPlannerRepository(db.sql);
    await r.ensureProvisioned(a, "2026-07-15", curriculum);
    const [{ id: d3 }] = await db.sql<{ id: string }[]>`SELECT id::text AS id FROM program_days WHERE user_id = ${a}::uuid AND date = '2026-07-17'`;
    fx = {
      a,
      f,
      g,
      d1Task1: "",
      d2Soru: "",
      d3,
      importDays: [
        {
          id: randomUUID(), date: "2026-07-15", dayNumber: 1, phase: "temel", isBuffer: false, isExamDay: false, isRestDay: false, note: null, closedAt: null,
          tasks: [{ id: randomUUID(), subjectKey: null, topicKey: null, type: "konu_calisma", title: "W8-N import", targetQuestions: null, status: "bekliyor", cancelNote: null, carriedFromTaskId: null, carryCount: 0, sortOrder: 1, completedAt: null }],
        },
      ],
    };
    fx = { ...fx, d1Task1: await idOf(a, "2026-07-15", 1), d2Soru: await idOf(a, "2026-07-16", 4) };
    const [{ type, target }] = await db.sql<{ type: string; target: number }[]>`SELECT type, target_questions AS target FROM tasks WHERE id = ${fx.d2Soru}::uuid`;
    expect([type, Number(target)]).toEqual(["soru_cozumu", 31]);
    await r.setTaskStatus(a, fx.d2Soru, { status: "tamamlandi" });
    const [{ status }] = await db.sql<{ status: string }[]>`SELECT status FROM tasks WHERE id = ${fx.d1Task1}::uuid`;
    expect(status).toBe("bekliyor");
    readsBefore = await reads();
  }, 180_000);

  afterAll(async () => {
    fs.rmSync(tokenFile, { force: true });
    fs.rmSync(freshFile, { force: true });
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
    expect(report.dbProbes).toHaveLength(6);
    expect(report.dbProbes.every((p: { outcome: string }) => p.outcome === "ACCEPTED")).toBe(true);
    expect(await footprint()).toEqual(before);
  }, 60_000);

  it("a lock timeout during the fence rolls the whole change back (both tables or none)", async () => {
    // an open writer lock on the SECOND fenced table: the program_days trigger is created inside the transaction, then
    // CREATE TRIGGER on tasks waits for the lock and times out — nothing may remain
    const holder = await db.sql.reserve();
    try {
      await holder`BEGIN`;
      await holder`LOCK TABLE tasks IN ROW EXCLUSIVE MODE`;
      const run = await runFenceCli(["--planner-db-url", db.url, "--fence", "--lock-timeout-ms", "300"]);
      expect(run.exitCode, run.output).toBe(1);
      const report = JSON.parse(run.output);
      expect(report.outcome).toBe("NOT_APPLIED_TIMEOUT");
      expect(report.catalog.map((t: { state: string }) => t.state)).toEqual(["TRIGGER_MISSING", "TRIGGER_MISSING"]);
    } finally {
      await holder`ROLLBACK`;
      holder.release();
    }
  }, 60_000);

  it("fenced: each of the 8 writers (repository, input that really writes) rejects with PLANNER_AUTHORITY_MOVED and changes nothing", async () => {
    const fence = await runFenceCli(["--planner-db-url", db.url, "--fence"]);
    expect(fence.exitCode, fence.output).toBe(0);
    const report = JSON.parse(fence.output);
    expect(report).toMatchObject({ action: "FENCE", outcome: "APPLIED", expectedStateReached: true, springWriteMarker: "ABSENT" });
    expect(report.catchUpTables.map((t: { state: string }) => t.state)).toEqual(["WRITABLE", "WRITABLE", "WRITABLE", "WRITABLE"]);

    const before = await footprint();
    const ws = writers();
    expect(ws.map((w) => w.writer)).toEqual([...PLANNER_WRITERS]);
    for (const w of ws) {
      await expect(w.run(), w.writer).rejects.toThrow(/PLANNER_AUTHORITY_MOVED/);
      expect(await footprint(), w.writer).toEqual(before);
    }
  }, 60_000);

  it("fenced: each write route fails (non-2xx), the cron's carryover and seal fail closed, reads answer identically", async () => {
    const before = await footprint();
    for (const w of routeWrites()) {
      const res = await api(w.token, "POST", w.route, w.body);
      expect(res.status, `${w.writer}: ${res.text}`).toBe(w.status);
      if (w.status !== 404) expect(res.text, w.writer).toContain("PLANNER_AUTHORITY_MOVED");
      expect(await footprint(), w.writer).toEqual(before);
    }
    const cron = new PlannerServiceClient({ baseUrl: base, serviceSecret: CRED.core, timeoutMs: 10_000 });
    await expect(cron.systemCarryover(fx.a, "2026-07-15")).rejects.toThrow(/Planner API 500.*PLANNER_AUTHORITY_MOVED/);
    await expect(cron.systemSeal(fx.a, "2026-07-15")).rejects.toThrow(/Planner API 500.*PLANNER_AUTHORITY_MOVED/);
    expect(await footprint()).toEqual(before);
    expect(await reads()).toEqual(readsBefore);
  }, 60_000);

  it("verify says FENCED: both DB probes raise, the API is bound, every route probe fails as expected, nothing changes", async () => {
    const before = await footprint();
    const run = await runVerifyCli(verifyArgs());
    const report = JSON.parse(run.output);
    expect(run.verdict, run.output).toBe("FENCED");
    expect(run.exitCode).toBe(0);
    expect(report.apiDbBinding).toBe("MATCHED");
    expect(report.routeProbesRun).toBe(true);
    expect(report.dbProbes.every((p: { outcome: string }) => p.outcome === "RAISED_FENCE")).toBe(true);
    expect(report.routeProbes.map((p: { id: string }) => p.id)).toEqual(FENCE_ROUTE_PROBES.map((p) => p.id));
    for (const p of report.routeProbes as Array<{ id: string; outcome: string; status: number }>) {
      const probe = FENCE_ROUTE_PROBES.find((r) => r.id === p.id)!;
      expect(p, p.id).toEqual({ id: p.id, outcome: probe.expectation === "MASKED_404" ? "REJECTED_MASKED" : "REJECTED_BY_FENCE", status: probe.expectedStatus });
    }
    for (const v of [fx.a, fx.f, fx.d1Task1, fx.d3]) expect(run.output).not.toContain(v);
    expect(await footprint()).toEqual(before);
  }, 120_000);

  it("fenced catch-up: rows committed before the fence drain through the Node relay; the catch-up tables stay writable", async () => {
    const [{ pending, facts, days }] = await db.sql<{ pending: number; facts: number; days: number }[]>`
      SELECT count(*)::int AS pending,
             count(*) FILTER (WHERE aggregate_type = 'learner_planner_facts')::int AS facts,
             count(*) FILTER (WHERE aggregate_type = 'learner_planner_days')::int AS days
        FROM domain_outbox WHERE processed_at IS NULL`;
    expect(facts).toBeGreaterThan(0);
    expect(days).toBeGreaterThan(0);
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

    // the delivery table and both stream tables accept writes while fenced (rolled back: W8-T's real relay drain is the
    // next test, so no delivery row may be left behind here)
    await expect(
      db.sql.begin(async (tx) => {
        const probe = await tx`
          INSERT INTO domain_outbox_platform_delivery (event_id, delivered_at)
          SELECT event_id, NOW() FROM domain_outbox WHERE aggregate_type = 'learner_planner_facts'
          ON CONFLICT (event_id) DO NOTHING RETURNING event_id`;
        expect(probe.length).toBe(facts);
        await tx`UPDATE planner_stream SET last_sequence = last_sequence`;
        await tx`UPDATE planner_fact_stream SET last_sequence = last_sequence`;
        throw new Error("rollback");
      }),
    ).rejects.toThrow(/^rollback$/);
    const [{ leftover }] = await db.sql<{ leftover: number }[]>`SELECT count(*)::int AS leftover FROM domain_outbox_platform_delivery`;
    expect(leftover).toBe(0);
    // the business tables are still fenced
    await expect(db.sql`UPDATE tasks SET carry_count = carry_count WHERE false`).rejects.toThrow(/PLANNER_AUTHORITY_MOVED/);
  }, 120_000);

  it("fenced catch-up: W8-T's real platform relay drains every pre-fence fact and writes its delivery rows while fenced", async () => {
    const relay = await loadW8tPlatformRelay();
    // the relay carries exactly the two T4 fact types, never planner.day.changed (brief §2 T5, §4 W8-T)
    expect([...relay.PLATFORM_RELAY_EVENT_TYPES].sort()).toEqual(
      [PLANNER_PROGRAM_DAY_STATE_CHANGED_EVENT_TYPE, PLANNER_TASK_STATE_CHANGED_EVENT_TYPE].sort(),
    );
    const factRows = await db.sql<{ event_id: string }[]>`
      SELECT event_id::text AS event_id FROM domain_outbox
       WHERE event_type IN (${PLANNER_PROGRAM_DAY_STATE_CHANGED_EVENT_TYPE}, ${PLANNER_TASK_STATE_CHANGED_EVENT_TYPE})
       ORDER BY event_id`;
    expect(factRows.length).toBeGreaterThan(0);
    const [{ preDelivered }] = await db.sql<{ preDelivered: number }[]>`SELECT count(*)::int AS "preDelivered" FROM domain_outbox_platform_delivery`;
    expect(preDelivered).toBe(0);
    await ensurePlatformBackboneSchema(backboneDb.sql);
    const business = await readDbFootprint(db.sql, "-infinity");

    const totals = { selected: 0, published: 0, alreadyPresent: 0, delivered: 0, rejected: 0, conflicts: 0, failures: 0 };
    for (let i = 0; i < 100; i++) {
      const r = await relay.platformRelayDrainOnce(db.sql, backboneDb.sql, { batchSize: 500 });
      expect(r.busy).toBe(false);
      totals.selected += r.selected;
      totals.published += r.published;
      totals.alreadyPresent += r.alreadyPresent;
      totals.delivered += r.delivered;
      totals.rejected += r.rejected;
      totals.conflicts += r.conflicts;
      totals.failures += r.failures.length;
      if (r.selected === 0 || r.delivered === 0) break;
    }
    const n = factRows.length;
    expect(totals).toEqual({ selected: n, published: n, alreadyPresent: 0, delivered: n, rejected: 0, conflicts: 0, failures: 0 });

    // delivery rows written by the relay in the fenced Planner DB, for exactly the pre-fence facts
    const deliveredRows = await db.sql<{ event_id: string }[]>`SELECT event_id::text AS event_id FROM domain_outbox_platform_delivery ORDER BY event_id`;
    expect(deliveredRows.map((r) => r.event_id)).toEqual(factRows.map((r) => r.event_id));
    // ...and present on the platform backbone, with no planner.day.changed row
    const published = await backboneDb.sql<{ event_id: string }[]>`SELECT event_id::text AS event_id FROM platform_event_backbone ORDER BY event_id`;
    expect(published.map((r) => r.event_id)).toEqual(factRows.map((r) => r.event_id));
    const [{ dayChanged }] = await backboneDb.sql<{ dayChanged: number }[]>`
      SELECT count(*)::int AS "dayChanged" FROM platform_event_backbone WHERE event_type = 'planner.day.changed'`;
    expect(dayChanged).toBe(0);
    // a re-run while fenced delivers nothing new
    const again = await relay.platformRelayDrainOnce(db.sql, backboneDb.sql, { batchSize: 500 });
    expect([again.selected, again.delivered, again.rejected, again.conflicts]).toEqual([0, 0, 0, 0]);

    // the business tables did not move and are still fenced
    expect(await readDbFootprint(db.sql, "-infinity")).toEqual(business);
    await expect(db.sql`UPDATE program_days SET note = note WHERE false`).rejects.toThrow(/PLANNER_AUTHORITY_MOVED/);
  }, 120_000);

  it("the fence fires for the table owner, under session_replication_role = replica, and on TRUNCATE", async () => {
    const owner = postgres(db.url, { max: 1, onnotice: () => undefined });
    try {
      const [{ is_owner }] = await owner<{ is_owner: boolean }[]>`
        SELECT pg_get_userbyid(c.relowner) = current_user AS is_owner FROM pg_class c WHERE c.oid = 'tasks'::regclass`;
      expect(is_owner).toBe(true);
      await expect(owner`DELETE FROM program_days WHERE false`).rejects.toThrow(/PLANNER_AUTHORITY_MOVED/);
      await expect(owner.begin(async (tx) => {
        await tx`SET LOCAL session_replication_role = replica`;
        await tx`UPDATE tasks SET status = status`;
      })).rejects.toThrow(/PLANNER_AUTHORITY_MOVED/);
      await expect(owner`TRUNCATE tasks`).rejects.toThrow(/PLANNER_AUTHORITY_MOVED/);
    } finally {
      await owner.end({ timeout: 5 });
    }
  }, 60_000);

  it("FENCED needs BOTH negatives: a fenced database behind a service that serves another database is NOT_FENCED, with no write sent", async () => {
    expect((await runFenceCli(["--planner-db-url", other.url, "--fence"])).exitCode).toBe(0);
    const before = await footprint();
    const run = await runVerifyCli(verifyArgs(other.url));
    const report = JSON.parse(run.output);
    expect(run.verdict).toBe("NOT_FENCED");
    expect(report.dbProbes.every((p: { outcome: string }) => p.outcome === "RAISED_FENCE")).toBe(true);
    expect(report.apiDbBinding).toBe("MISMATCH");
    expect(report.routeProbesRun).toBe(false);
    expect(report.routeProbes.every((p: { outcome: string }) => p.outcome === "NOT_RUN")).toBe(true);
    expect(await footprint()).toEqual(before);
  }, 120_000);

  it("a partial fence (one trigger dropped) is NOT_FENCED and runs no route probe; re-fencing restores FENCED", async () => {
    await db.sql.unsafe("DROP TRIGGER planner_authority_moved_fence ON tasks");
    const partial = JSON.parse((await runVerifyCli(verifyArgs())).output);
    expect(partial.verdict).toBe("NOT_FENCED");
    expect(partial.routeProbesRun).toBe(false);
    expect(partial.reasons).toEqual(expect.arrayContaining(["CATALOG tasks: TRIGGER_MISSING", "DB_PROBE tasks INSERT: ACCEPTED"]));
    expect((await runFenceCli(["--planner-db-url", db.url, "--fence"])).exitCode).toBe(0);
    expect((await runVerifyCli(verifyArgs())).verdict).toBe("FENCED");
  }, 120_000);

  it("unfenced (confirmed local pre-authority drill): the same 8 writes succeed and really write", async () => {
    const run = await runFenceCli(["--planner-db-url", db.url, "--unfence", "--confirm-local-pre-authority-drill"]);
    expect(run.exitCode, run.output).toBe(0);
    const report = JSON.parse(run.output);
    expect(report).toMatchObject({ action: "UNFENCE", outcome: "APPLIED", expectedStateReached: true });
    expect(report.notice).toContain("NOT the cutover rollback");
    for (const w of writers()) {
      const before = (await footprint()) as Record<string, unknown>;
      await w.run();
      const after = (await footprint()) as Record<string, unknown>;
      expect(after.taskDigest !== before.taskDigest || after.dayDigest !== before.dayDigest, `${w.writer} wrote no row`).toBe(true);
      expect(after.outbox as number, `${w.writer} emitted nothing`).toBeGreaterThan(before.outbox as number);
    }
    const [{ n }] = await db.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'planner_authority_moved_fence'`;
    expect(n).toBe(0);
    expect((await runVerifyCli(verifyArgs())).verdict).toBe("NOT_FENCED");
  }, 120_000);

  it("--unfence refuses after the Spring-write marker: nothing is removed and writes stay fenced", async () => {
    expect((await runFenceCli(["--planner-db-url", db.url, "--fence"])).exitCode).toBe(0);
    const marker = await runFenceCli(["--planner-db-url", db.url, "--record-spring-write-marker", "--confirm-spring-accepted-authoritative-write"]);
    expect(marker.exitCode, marker.output).toBe(0);
    expect(JSON.parse(marker.output)).toMatchObject({ action: "RECORD_SPRING_WRITE_MARKER", outcome: "APPLIED", springWriteMarker: "PRESENT" });
    const refused = await runFenceCli(["--planner-db-url", db.url, "--unfence", "--confirm-local-pre-authority-drill"]);
    expect(refused.exitCode, refused.output).toBe(2);
    const report = JSON.parse(refused.output);
    expect(report).toMatchObject({ action: "UNFENCE", outcome: "REFUSED_SPRING_WRITE_MARKER", expectedStateReached: false, springWriteMarker: "PRESENT" });
    expect(report.catalog.map((t: { state: string }) => t.state)).toEqual(["FENCED", "FENCED"]);
    await expect(repo().sealDay(fx.a, "2026-07-16")).rejects.toThrow(/PLANNER_AUTHORITY_MOVED/);
  }, 60_000);
});
