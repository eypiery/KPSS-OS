/**
 * W8-X — the cross-runtime PLANNER SHADOW E2E (WAVE8_EXECUTION_BRIEF §4 W8-X; §2 T4–T12, T17; C7, C19). Every hop is
 * the production module, on ONE disposable PostgreSQL 17 container (the Java driver's; Node creates its own databases in
 * it from the announced admin URL; every URL is an argument, never `process.env`):
 *
 *   planner-api (REAL HTTP app, production PostgresPlannerRepository + W8-B baseline source + W8-P facts,
 *                MockPlannerClock, InMemoryPlannerProgressProvider)
 *   with 5 seeded learners — 3 attributed (`A1`, `A2`, `A3`), 1 `NoBaseline` (`NB1`), 1 `INELIGIBLE` (`IN1`) —
 *   running W8-L's scenario split at a mid-point:
 *     1. pre-backfill writes (provision, status, reconcile, append, rest day incl. C19 count-reset, carryover,
 *        MIGRATION_BASELINE seal on A1, initial import on A3, provision on NB1 & IN1)
 *        → Node relay + read-api bootstrap/consume + platform relay
 *        → mid-point Spring backfill (W8-H's PlannerBackfillRunner): 3 completed, 1 NO_BASELINE, 1 INELIGIBLE
 *     2. tail writes (carryover rerun, carry_blocked at count 2, 100-task partial carry, post-seal edit on A1;
 *        tail reconcile, LIVE_TAIL seal + post-seal edit on A2; tail IMPORTED_SEALED + orphan devredildi anomaly on A3)
 *        → Node relay + read-api consume + platform relay → W8-F's shadow consumer (assembled by the driver)
 *        → W8-K's operator parity CLI (`scripts/planner/run-parity.ts` → `PlannerParityCli`):
 *          CLEAN on all 5 checks, compared = 3 attributed, 2 parked as NOT_COMPARED (NO_BASELINE, INELIGIBLE), no LAGGING,
 *          post-seal edits & import anomaly & REST_DAY links classified (not drift)
 *        → superuser-corrupted mirror row → DRIFT (ACTIVE_STATE bite)
 *        → control run without platform relay / relay disabled → 0 platform deliveries, byte-identical read-api
 *          learner-home and identical legacy planner GET outputs.
 *
 * T17: nothing here skips. A missing platform-app classpath record (or the driver class in it) or no Docker engine FAILS
 * the run with the reason. The report `<W8_X_EVIDENCE_DIR>/x-report.json` (schema `kpss.w8x-planner-shadow-e2e-report.v1`,
 * scripts/w8/collect-evidence.ts) lists every part that did not complete in `skippedParts`; K's JSON reports are written
 * next to it. Without `W8_X_EVIDENCE_DIR` both go to a temporary directory.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { localOnly } from "@/test/__tests__/cross-runtime/core-db";
import { PlannerDriver, plannerDriverPrerequisites, type PlannerDriverReady } from "@/test/__tests__/cross-runtime/w8-planner-driver";
import { runPlannerParity, type PlannerParityRun } from "../../scripts/planner/run-parity";
import {
  W8X_REPORT_SCHEMA,
  type ParityRunRole,
  type PlannerParityReportJson,
  type W8XReport,
} from "../../scripts/w8/collect-evidence";
import { runPlatformRelayIfEnabled } from "../../services/planner-api/src/events/platform-outbox-relay.js";
import { resolvePlatformRelayConfig } from "../../services/planner-api/src/events/platform-relay-config.js";
import { captureLearnerHome, captureLegacyOutputs, type LearnerHomeCaptureEntry } from "./__tests__/w8-planner-shadow-e2e/captures";
import { NodeStack } from "./__tests__/w8-planner-shadow-e2e/node-stack";
import { runPreBackfillScenario, runTailScenario, type LearnerIds } from "./__tests__/w8-planner-shadow-e2e/scenario";

const TAG = "[w8-planner-shadow-e2e]";
const RUN_KEY = "w8x-mid-backfill";
const AS_OF = "2026-07-20";
// Day 9 in canonical-data.ts (day 8 2026-07-22 is isBuffer: true with tasks: []).
const READ_API_NOW = new Date("2026-07-23T09:00:00.000Z");

const PARTS = [
  "pre-backfill",
  "backfill",
  "tail-writes",
  "shadow-apply",
  "live-clean",
  "corrupted-mirror",
  "control-non-interference",
] as const;
type Part = (typeof PARTS)[number];

const LABELS = ["A1", "A2", "A3", "NB1", "IN1"] as const;
const ids = Object.fromEntries(LABELS.map((l) => [l, randomUUID()])) as unknown as LearnerIds;
const ATTRIBUTED = [ids.A1, ids.A2, ids.A3];
const NO_BASELINE = [ids.NB1];
const INELIGIBLE = [ids.IN1];
const SEEDED = [...ATTRIBUTED, ...NO_BASELINE, ...INELIGIBLE];

const classpathFile = process.env.W8_X_CLASSPATH_FILE ? path.resolve(process.env.W8_X_CLASSPATH_FILE) : undefined;
const xDir = process.env.W8_X_EVIDENCE_DIR ? path.resolve(process.env.W8_X_EVIDENCE_DIR) : fs.mkdtempSync(path.join(os.tmpdir(), "w8x-evidence-"));
const xRel = (file: string) => `${path.basename(xDir)}/${file}`;

let driver: PlannerDriver | undefined;
let ready: PlannerDriverReady;
let stack: NodeStack | undefined;
let platformSql: postgres.Sql | undefined;
let plannerJdbcUrl = "";
let plannerPostgresUrl = "";
let backboneJdbcUrl = "";

const completed = new Set<Part>();
const parityRuns: Partial<Record<ParityRunRole, string>> = {};
let backfillSummary: W8XReport["backfill"] | null = null;
let learnerHomeWithRelay: Record<string, string> = {};
let learnerHomeEntriesWithRelay: Record<string, LearnerHomeCaptureEntry> = {};
let learnerHomeWithoutRelay: Record<string, string> = {};
let legacyOutputsWithRelay: Record<string, string> = {};
let legacyOutputsWithoutRelay: Record<string, string> = {};
let relayDisabledDeliveries = -1;
let classifiedSummary: W8XReport["classified"] | null = null;

function platformDb(): postgres.Sql {
  if (!platformSql) throw new Error("no connection to the platform database");
  return platformSql;
}

async function runParity(role: ParityRunRole, extra: string[] = []): Promise<{ run: PlannerParityRun; report: PlannerParityReportJson }> {
  const out = path.join(xDir, `k-${role}.json`);
  const run = await runPlannerParity(
    [
      "--baseline-url", stack!.plannerBaseUrl,
      "--planner-jdbc-url", plannerJdbcUrl,
      "--planner-user", ready.plannerRole,
      "--backbone-jdbc-url", backboneJdbcUrl,
      "--backbone-user", ready.backboneReaderRole,
      "--consumer", ready.consumer,
      "--run-key", RUN_KEY,
      "--as-of", AS_OF,
      "--out", out,
      "--page-size", "2",
      "--lag-retries", "2",
      ...(classpathFile ? ["--classpath-file", classpathFile] : []),
      ...extra,
    ],
    {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      KPSS_PLATFORM_PLANNER_BASELINE_CREDENTIAL: ready.baselineCredential,
      KPSS_PLANNER_PARITY_DB_PASSWORD: ready.rolePassword,
      KPSS_PLANNER_PARITY_BACKBONE_PASSWORD: ready.backboneReaderPassword,
    },
  );
  expect(fs.existsSync(out), `${role}: no K report written\n${run.stderr}`).toBe(true);
  parityRuns[role] = xRel(`k-${role}.json`);
  return { run, report: JSON.parse(fs.readFileSync(out, "utf8")) as PlannerParityReportJson };
}

function writeReport(): void {
  const report: Omit<W8XReport, "parityRuns" | "backfill" | "classified"> & {
    parityRuns: Partial<Record<ParityRunRole, string>>;
    backfill: W8XReport["backfill"];
    classified: W8XReport["classified"];
  } = {
    schema: W8X_REPORT_SCHEMA,
    learners: {
      attributed: [...ATTRIBUTED],
      noBaseline: [...NO_BASELINE],
      ineligible: [...INELIGIBLE],
    },
    backfill: backfillSummary ?? {
      completedCheckpoints: -1,
      rejected: { NO_BASELINE: -1, ELIGIBILITY_NOT_ESTABLISHED: -1, INELIGIBLE: -1, INTEGRITY_VIOLATION: -1 },
    },
    learnerHome: {
      withRelay: learnerHomeWithRelay,
      controlWithoutRelay: learnerHomeWithoutRelay,
    },
    relayDisabled: {
      platformDeliveries: relayDisabledDeliveries,
      legacyOutputs: {
        withRelay: legacyOutputsWithRelay,
        withoutRelay: legacyOutputsWithoutRelay,
      },
    },
    classified: classifiedSummary ?? {
      postSealChanges: -1,
      ledgerAnomalies: -1,
      restDayLinks: { legacy: -1, spring: -1 },
    },
    parityRuns,
    skippedParts: PARTS.filter((p) => !completed.has(p)),
  };
  fs.mkdirSync(xDir, { recursive: true });
  fs.writeFileSync(path.join(xDir, "x-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

describe("W8-X Planner cross-runtime shadow e2e (planner-api → facts → relay → platform backbone → Spring backfill + shadow → parity CLI)", () => {
  beforeAll(async () => {
    const runtime = plannerDriverPrerequisites(classpathFile);
    // T17: a missing prerequisite FAILS the run (never a skip)
    if ("missing" in runtime) throw new Error(`${TAG} cannot run: ${runtime.missing}`);
    driver = await PlannerDriver.start(runtime);
    ready = driver.ready;

    const provisioned = (await driver.send({
      cmd: "provision",
      attributed: ATTRIBUTED,
      noBaseline: NO_BASELINE,
      ineligible: INELIGIBLE,
    })) as unknown as {
      plannerJdbcUrl: string;
      plannerPostgresUrl: string;
      backboneJdbcUrl: string;
      backboneUrl: string;
    };
    plannerJdbcUrl = provisioned.plannerJdbcUrl;
    plannerPostgresUrl = provisioned.plannerPostgresUrl;
    backboneJdbcUrl = provisioned.backboneJdbcUrl;
    platformSql = postgres(localOnly(plannerPostgresUrl), { max: 2, onnotice: () => undefined });

    stack = await NodeStack.start({
      adminUrl: ready.adminUrl,
      platformBackboneUrl: provisioned.backboneUrl,
      springBaseUrl: ready.springBaseUrl,
      readApiToPlatformCredential: ready.readApiCredential,
      platformPlannerCredential: ready.baselineCredential,
      today: "2026-07-15",
      readApiNow: READ_API_NOW,
      prefix: "w8x",
    });

    // ---- 1. Pre-backfill scenario on real planner-api → read-api current + pre-backfill facts on backbone -----------
    await runPreBackfillScenario(stack, ids);
    completed.add("pre-backfill");

    await driver.send({ cmd: "startApp", http: true });
    await stack.pumpReadPath();
    const boot = await stack.bootstrapReadApi(SEEDED);
    for (const [user, bySource] of Object.entries(boot)) {
      for (const [source, status] of Object.entries(bySource)) {
        expect(status, `read-api bootstrap ${source} of ${user}`).not.toMatch(/fail/i);
      }
    }
    await stack.pumpReadPath();
    // Pre-backfill facts reach the platform backbone BEFORE the backfill: shadow must treat them as snapshotCovered.
    const preRelayed = await stack.relayPlatform();
    expect(preRelayed.published).toBeGreaterThan(0);

    // ---- 2. Mid-point backfill (W8-H's PlannerBackfillRunner) ------------------------------------------------------
    await driver.send({ cmd: "stopApp" });
    await driver.send({ cmd: "startApp", runKey: RUN_KEY, baselineUrl: stack.plannerBaseUrl, http: true });
  }, 1_500_000);

  afterAll(async () => {
    try {
      writeReport();
    } finally {
      await platformSql?.end({ timeout: 2 }).catch(() => undefined);
      await stack?.close();
      await driver?.stop();
    }
  }, 300_000);

  it("mid-point backfill ran at captured watermarks: 3 attributed completed, 1 NO_BASELINE & 1 INELIGIBLE parked", async () => {
    const legacy = await stack!.plannerSql<{ user_id: string; ps: string; pfs: string }[]>`
      SELECT u.user_id::text AS user_id,
             coalesce((SELECT last_sequence FROM planner_stream s WHERE s.user_id = u.user_id), 0)::text AS ps,
             coalesce((SELECT last_sequence FROM planner_fact_stream f WHERE f.user_id = u.user_id), 0)::text AS pfs
      FROM (SELECT DISTINCT user_id FROM program_days) u`;
    expect(new Set(legacy.map((r) => r.user_id))).toEqual(new Set(SEEDED));

    const [run] = await platformDb()<{ status: string; imported_count: number; rejected_count: number }[]>`
      SELECT status, imported_count, rejected_count FROM planner.planner_backfill_run WHERE run_key = ${RUN_KEY}`;
    expect(run).toMatchObject({ status: "completed", imported_count: 3, rejected_count: 2 });

    const checkpoints = await platformDb()<{ user_id: string; status: string; rejection_reason: string | null; watermark: Record<string, number> }[]>`
      SELECT user_id::text AS user_id, status, rejection_reason, watermark
      FROM planner.planner_backfill_checkpoint WHERE run_key = ${RUN_KEY}`;
    expect(new Set(checkpoints.map((c) => c.user_id))).toEqual(new Set(SEEDED));

    for (const u of ATTRIBUTED) {
      const c = checkpoints.find((x) => x.user_id === u)!;
      const l = legacy.find((x) => x.user_id === u)!;
      const w = typeof c.watermark === "string" ? (JSON.parse(c.watermark) as Record<string, number>) : c.watermark;
      expect(c.status, `attributed ${u}`).toBe("completed");
      expect(c.rejection_reason).toBeNull();
      expect({ ps: Number(w.plannerStream), pfs: Number(w.plannerFactStream) }).toEqual({
        ps: Number(l.ps),
        pfs: Number(l.pfs),
      });
      expect(Number(w.plannerFactStream)).toBeGreaterThan(0);
    }

    const nb = checkpoints.find((x) => x.user_id === ids.NB1)!;
    expect(nb.status).toBe("rejected");
    expect(nb.rejection_reason).toBe("NO_BASELINE");

    const inel = checkpoints.find((x) => x.user_id === ids.IN1)!;
    expect(inel.status).toBe("rejected");
    expect(inel.rejection_reason).toBe("INELIGIBLE");

    // §M32 provenance: MIGRATION_BASELINE rows for attributed learners only, 0 LIVE_TAIL rows yet
    const [{ liveTail }] = await platformDb()<{ liveTail: number }[]>`
      SELECT ((SELECT count(*) FROM planner.planner_program_day WHERE origin = 'LIVE_TAIL')
            + (SELECT count(*) FROM planner.planner_task WHERE origin = 'LIVE_TAIL'))::int AS "liveTail"`;
    expect(liveTail).toBe(0);
    for (const parked of [...NO_BASELINE, ...INELIGIBLE]) {
      const [{ n }] = await platformDb()<{ n: number }[]>`
        SELECT ((SELECT count(*) FROM planner.planner_program_day WHERE user_id = ${parked}::uuid)
              + (SELECT count(*) FROM planner.planner_task WHERE user_id = ${parked}::uuid))::int AS n`;
      expect(n, `parked learner ${parked} must have no mirror rows`).toBe(0);
    }

    const countRejected = (reason: string) => checkpoints.filter((c) => c.status === "rejected" && c.rejection_reason === reason).length;
    backfillSummary = {
      completedCheckpoints: checkpoints.filter((c) => c.status === "completed").length,
      rejected: {
        NO_BASELINE: countRejected("NO_BASELINE"),
        ELIGIBILITY_NOT_ESTABLISHED: countRejected("ELIGIBILITY_NOT_ESTABLISHED"),
        INELIGIBLE: countRejected("INELIGIBLE"),
        INTEGRITY_VIOLATION: countRejected("INTEGRITY_VIOLATION"),
      },
    };
    completed.add("backfill");
  }, 120_000);

  it("tail writes drain through Node + platform relays into Spring shadow (LIVE_TAIL, IMPORTED_SEALED, post-seal changes, 0 incidents)", async () => {
    await runTailScenario(stack!, ids);
    completed.add("tail-writes");

    await stack!.pumpReadPath();
    const tailRelayed = await stack!.relayPlatform();
    expect(tailRelayed.published).toBeGreaterThan(0);

    const d = await driver!.send({ cmd: "drain", maxPasses: 60 });
    expect(d, "shadow drain").toMatchObject({ incidents: 0, failed: 0, unattributable: 0, backlog: 0, pending: 0 });
    expect(Number(d.applied)).toBeGreaterThan(0);
    expect(Number(d.snapshotCovered)).toBeGreaterThan(0);
    expect(Number(d.sealedRecords)).toBeGreaterThanOrEqual(2); // A2 LIVE_TAIL + A3 IMPORTED_SEALED
    expect(Number(d.postSealChanges)).toBeGreaterThanOrEqual(2); // A1 + A2 post-seal edits

    // Every attributed learner's cursor is OPEN and caught up to legacy planner_fact_stream; parked learners have no cursor
    for (const u of ATTRIBUTED) {
      const [{ last_sequence }] = await stack!.plannerSql<{ last_sequence: string }[]>`
        SELECT last_sequence::text AS last_sequence FROM planner_fact_stream WHERE user_id = ${u}::uuid`;
      const [cursor] = await platformDb()<{ status: string; applied_sequence: string }[]>`
        SELECT status, applied_sequence::text AS applied_sequence
        FROM planner.planner_apply_cursor WHERE consumer_name = ${ready.consumer} AND user_id = ${u}::uuid`;
      expect(cursor?.status, `cursor status of ${u}`).toBe("OPEN");
      expect(Number(cursor?.applied_sequence)).toBe(Number(last_sequence));
    }
    for (const parked of [...NO_BASELINE, ...INELIGIBLE]) {
      const rows = await platformDb()<{ status: string }[]>`
        SELECT status FROM planner.planner_apply_cursor WHERE consumer_name = ${ready.consumer} AND user_id = ${parked}::uuid`;
      expect(rows, `no cursor for parked learner ${parked}`).toHaveLength(0);
    }

    // No planner.* fact in any Spring platform outbox; no planner.platform_outbox table
    const [{ reg }] = await platformDb()<{ reg: string | null }[]>`SELECT to_regclass('planner.platform_outbox')::text AS reg`;
    expect(reg).toBeNull();
    const [{ leaked }] = await platformDb()<{ leaked: number }[]>`
      SELECT count(*)::int AS leaked FROM public.platform_outbox WHERE event_type LIKE 'planner.%'`;
    expect(leaked).toBe(0);

    // Capture learner-home & legacy planner GET outputs with platform relay ON
    const lh = await captureLearnerHome(stack!, SEEDED);
    learnerHomeEntriesWithRelay = lh.entries;
    learnerHomeWithRelay = lh.digests;
    legacyOutputsWithRelay = await captureLegacyOutputs(stack!, SEEDED, AS_OF, new Set([ids.A3]));

    // Non-vacuity: attributed active learners have ready todayTasks on READ_API_NOW
    for (const u of [ids.A1, ids.A2]) {
      const body = lh.entries[u]!.body as { tiles?: { todayTasks?: { status: string; value?: unknown[] } } };
      expect(body.tiles?.todayTasks?.status, `todayTasks ready for ${u}`).toBe("ready");
      expect((body.tiles?.todayTasks?.value ?? []).length).toBeGreaterThan(0);
    }

    completed.add("shadow-apply");
  }, 300_000);

  it("K parity CLI live-clean run: CLEAN on all 5 checks, compared = 3, 2 parked NOT_COMPARED, post-seal & anomaly & REST_DAY classified", async () => {
    const { run, report } = await runParity("live-clean", ["--record"]);
    expect(run.code, `${run.stderr}\n${JSON.stringify(report)}`).toBe(0);
    expect(report.report).toBe("planner.parity.v1");
    expect(report.verdict).toBe("CLEAN");
    expect(report.legacyLearners).toBe(SEEDED.length);
    expect(report.compared).toBe(ATTRIBUTED.length);
    expect(report.notCompared).toBe(NO_BASELINE.length + INELIGIBLE.length);
    expect(report.notComparedByReason).toEqual({
      LAGGING: 0,
      NO_BASELINE: 1,
      ELIGIBILITY_NOT_ESTABLISHED: 0,
      INELIGIBLE: 1,
      INTEGRITY_VIOLATION: 0,
      BACKFILL_IN_PROGRESS: 0,
      NOT_BACKFILLED: 0,
    });
    expect(report.driftedLearners).toBe(0);
    expect(report.globalFindings).toEqual([]);
    expect(report.driftByCheck).toEqual({
      POSITION: 0,
      SHADOW: 0,
      ACTIVE_STATE: 0,
      LEDGER: 0,
      SEALED_HISTORY: 0,
      PROGRAM_OUTPUT: 0,
      DECISION_REPLAY: 0,
    });
    expect(report.program.cases).toBe(102);
    expect(report.program.mismatches).toBe(0);
    expect(run.result?.reportId).toMatch(/^[0-9a-f-]{36}$/);

    // Attributed learners compared with equal positions (no LAGGING)
    for (const u of ATTRIBUTED) {
      const l = report.learners.find((x) => x.userId === u)!;
      expect(l.status).toBe("CLEAN");
      expect(l.notComparedReason).toBeNull();
      expect(l.appliedPosition).toBe(l.pagePosition);
      expect(l.findings).toEqual([]);
      expect(l.ledger).not.toBeNull();
      expect(l.sealed).not.toBeNull();
      expect(l.replay).not.toBeNull();
      expect(l.program).not.toBeNull();
    }
    expect(report.learners.find((x) => x.userId === ids.NB1)).toMatchObject({ status: "NOT_COMPARED", notComparedReason: "NO_BASELINE" });
    expect(report.learners.find((x) => x.userId === ids.IN1)).toMatchObject({ status: "NOT_COMPARED", notComparedReason: "INELIGIBLE" });

    // Classified informational counts (never drift)
    expect(report.informational.postSealChanges).toBeGreaterThanOrEqual(2);
    expect(report.informational.legacyLedgerAnomalies).toBeGreaterThanOrEqual(1);
    expect(report.informational.restDayResets).toBeGreaterThanOrEqual(1);
    expect(report.informational.carryReplayed).toBeGreaterThanOrEqual(1);
    expect(report.informational.reconcileReplayed).toBeGreaterThanOrEqual(1);

    // Independently verify REST_DAY link counts in both legacy and Spring ledgers
    const [{ legacyRestLinks }] = await stack!.plannerSql<{ legacyRestLinks: number }[]>`
      SELECT count(*)::int AS "legacyRestLinks"
      FROM tasks child
      JOIN tasks parent ON parent.id = child.carried_from_task_id AND parent.user_id = child.user_id
      JOIN program_days pday ON pday.id = parent.program_day_id AND pday.user_id = parent.user_id
      WHERE child.user_id = ANY(${ATTRIBUTED}::uuid[])
        AND child.carry_count = 0
        AND pday.is_rest_day = true`;
    const [{ springRestLinks }] = await platformDb()<{ springRestLinks: number }[]>`
      SELECT count(*)::int AS "springRestLinks"
      FROM planner.planner_task child
      JOIN planner.planner_task parent ON parent.legacy_task_id = child.carried_from_task_id AND parent.user_id = child.user_id
      JOIN planner.planner_program_day pday ON pday.legacy_day_id = parent.legacy_day_id AND pday.user_id = parent.user_id
      WHERE child.user_id = ANY(${ATTRIBUTED}::uuid[])
        AND child.carry_count = 0
        AND pday.is_rest_day = true`;
    expect(legacyRestLinks).toBeGreaterThan(0);
    expect(springRestLinks).toBe(legacyRestLinks);
    const kRestDayLinks = report.learners
      .filter((l) => l.ledger !== null)
      .reduce((sum, l) => sum + Number((l.ledger as Record<string, unknown>).restDayLinks ?? 0), 0);
    expect(kRestDayLinks).toBe(legacyRestLinks);

    const [{ postSealDb }] = await platformDb()<{ postSealDb: number }[]>`SELECT count(*)::int AS "postSealDb" FROM planner.planner_post_seal_change`;
    expect(postSealDb).toBe(report.informational.postSealChanges);

    classifiedSummary = {
      postSealChanges: report.informational.postSealChanges,
      ledgerAnomalies: report.informational.legacyLedgerAnomalies,
      restDayLinks: { legacy: legacyRestLinks, spring: springRestLinks },
    };
    completed.add("live-clean");
  }, 300_000);

  it("superuser-corrupted mirror row → DRIFT (ACTIVE_STATE bite)", async () => {
    const victim = ids.A1;
    const [row] = await platformDb()<{ legacy_task_id: string }[]>`
      SELECT min(legacy_task_id::text) AS legacy_task_id FROM planner.planner_task WHERE user_id = ${victim}::uuid`;
    expect(row?.legacy_task_id).toBeTruthy();

    await platformDb()`
      UPDATE planner.planner_task SET sort_order = sort_order + 1
      WHERE user_id = ${victim}::uuid AND legacy_task_id = ${row!.legacy_task_id}::uuid`;
    let drift: { run: PlannerParityRun; report: PlannerParityReportJson };
    try {
      drift = await runParity("corrupted-mirror");
    } finally {
      await platformDb()`
        UPDATE planner.planner_task SET sort_order = sort_order - 1
        WHERE user_id = ${victim}::uuid AND legacy_task_id = ${row!.legacy_task_id}::uuid`;
    }
    expect(drift.run.code, drift.run.stderr).toBe(1);
    expect(drift.report.verdict).toBe("DRIFT");
    expect(drift.report.driftedLearners).toBe(1);
    expect(drift.report.driftByCheck.ACTIVE_STATE).toBe(1);
    const v = drift.report.learners.find((x) => x.userId === victim)!;
    expect(v.status).toBe("DRIFT");
    expect(v.findings.some((f) => f.check === "ACTIVE_STATE" && f.code === "MIRROR_ROW_STATE_MISMATCH")).toBe(true);
    for (const other of ATTRIBUTED.filter((u) => u !== victim)) {
      expect(drift.report.learners.find((x) => x.userId === other)?.status).toBe("CLEAN");
    }
    completed.add("corrupted-mirror");
  }, 300_000);

  it("control run without platform relay / relay disabled: 0 platform deliveries, byte-identical learner-home and legacy outputs", async () => {
    const controlStack = await NodeStack.start({
      adminUrl: ready.adminUrl,
      springBaseUrl: ready.springBaseUrl,
      readApiToPlatformCredential: ready.readApiCredential,
      platformPlannerCredential: ready.baselineCredential,
      today: "2026-07-15",
      readApiNow: READ_API_NOW,
      prefix: "w8x_ctrl",
    });
    try {
      // Relay disabled config opens no platform connection and writes zero delivery rows
      const disabledCfg = resolvePlatformRelayConfig(controlStack.plannerDatabaseUrl, controlStack.nodeBackboneDatabaseUrl, {
        enabled: undefined,
        platformBackboneDatabaseUrl: undefined,
      });
      expect(disabledCfg).toEqual({ enabled: false });
      const relaySummary = await runPlatformRelayIfEnabled(disabledCfg, {
        plannerSql: controlStack.plannerSql,
        connect: () => {
          throw new Error("disabled platform relay must never connect");
        },
        signal: new AbortController().signal,
      });
      expect(relaySummary).toBeNull();

      await runPreBackfillScenario(controlStack, ids);
      await controlStack.pumpReadPath();
      await controlStack.bootstrapReadApi(SEEDED);
      await controlStack.pumpReadPath();
      await runTailScenario(controlStack, ids);
      await controlStack.pumpReadPath();

      const [{ deliveries }] = await controlStack.plannerSql<{ deliveries: number }[]>`
        SELECT count(*)::int AS deliveries FROM domain_outbox_platform_delivery`;
      expect(deliveries).toBe(0);
      relayDisabledDeliveries = deliveries;

      const ctrlLh = await captureLearnerHome(controlStack, SEEDED);
      learnerHomeWithoutRelay = ctrlLh.digests;
      legacyOutputsWithoutRelay = await captureLegacyOutputs(controlStack, SEEDED, AS_OF, new Set([ids.A3]));

      for (const u of SEEDED) {
        expect(ctrlLh.entries[u]!.status, `control learner-home status of ${u}`).toBe(learnerHomeEntriesWithRelay[u]!.status);
        expect(learnerHomeWithoutRelay[u], `learner-home digest match for ${u}`).toBe(learnerHomeWithRelay[u]);
        expect(legacyOutputsWithoutRelay[u], `legacy planner GET digest match for ${u}`).toBe(legacyOutputsWithRelay[u]);
      }
    } finally {
      await controlStack.close();
    }
    completed.add("control-non-interference");
  }, 600_000);
});
