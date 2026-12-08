/**
 * W7-X — the cross-runtime LEARNING SHADOW E2E (WAVE7_EXECUTION_BRIEF §4 W7-X; §1 C27; §2 T5, T7, T9, T17, T20). Every
 * hop is the production module, on ONE disposable PostgreSQL 17 container (the Java driver's; Node creates its own
 * databases in it from the announced admin URL; every URL is an argument, never `process.env`, C25):
 *
 *   progress-api (REAL HTTP app, production repository wiring) with six seeded learners — active A1..A3, control C1..C3 —
 *   holding sessions, SR items, reviews, wrong answers and topic progress; the Node relay and read-api's backbone
 *   consumer pumped after every step; read-api's platform source = the REAL Spring platform
 *   → capture A (Spring migrated-baseline + selected, read-api learner-home, W7-B normalisation)
 *   → the REAL baseline route → W7-H's backfill runner in the REAL platform app, at the captured watermarks, in three
 *     platform databases that differ only in the curriculum mapping: READY (W7-D2 fixture (a) sealed with its KE
 *     concepts), NOT_READY (fixture (b) sealed) and UNSEALED → capture B (= A, byte-identical, every learner)
 *   → live writes of every kind on the active set → `domain_outbox` → W7-T's platform relay → `platform_event_backbone`
 *     → W7-F's shadow consumer (assembled by the driver, never wired) in each database → W7-K's operator CLI
 *     (`scripts/learning/run-parity.ts` → `LearningParityCli`):
 *       live CLEAN (compared = the seeded set), capture C (control set = A on all routes, Preparation routes = A for every
 *       learner, an active learner's learner-home differs), BLOCKED_MAPPING with no seal and with fixture (b), an injected
 *       drift → MISMATCH, fixture (a) CLEAN again (GLK / GSR / concept progress incl. the untouched fan-in topic), and
 *       one deliberately skipped fact → SEQUENCE_GAP after the hold bound;
 *   and W7-B's read golden re-captured green on the same PostgreSQL 17 server.
 *
 * T17: nothing here skips. A missing platform-app classpath record (or the driver class in it) or no Docker engine FAILS
 * the run with the reason. The report `<W7_X_EVIDENCE_DIR>/x-report.json` (schema `kpss.w7x-learning-shadow-e2e-report.v1`,
 * scripts/w7/collect-evidence.ts) lists every part that did not complete in `skippedParts`; K's JSON reports are written
 * next to it. Without `W7_X_EVIDENCE_DIR` both go to a temporary directory.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { localOnly } from "@/test/__tests__/cross-runtime/core-db";
import { LearningDriver, learningDriverPrerequisites, type LearningDriverReady } from "@/test/__tests__/cross-runtime/w7-learning-driver";
import { runLearningParity, type LearningParityRun } from "../../scripts/learning/run-parity";
import { createGoldenProgressApp, diffCaptures, seedAndCaptureLegacyReads, type GoldenCapture } from "../../services/progress-api/src/__tests__/support/legacy-read-capture.js";
import { runProgressMigrations } from "../../services/progress-api/src/db/migrate.js";
import { PARITY_RUN_ROLES, W7X_REPORT_SCHEMA, type W7XReport } from "../../scripts/w7/collect-evidence";
import { capture, digests, ROUTE, SNAPSHOT_ROUTE_KEYS, type Capture } from "./__tests__/w7-learning-shadow-e2e/captures";
import { NodeStack, NODE_CREDENTIALS } from "./__tests__/w7-learning-shadow-e2e/node-stack";
import {
  corpusPlans,
  liveWrites,
  pickCorpusTopics,
  seedLearner,
  type CorpusTopics,
  type FixtureView,
  type LiveWriteLog,
  type SeededLearner,
  utcDate,
} from "./__tests__/w7-learning-shadow-e2e/scenario";

const TAG = "[w7-learning-shadow-e2e]";
const VARIANTS = ["READY", "NOT_READY", "UNSEALED"] as const;
type Variant = (typeof VARIANTS)[number];
const RUN_KEY: Record<Variant, string> = { READY: "w7x-ready", NOT_READY: "w7x-not-ready", UNSEALED: "w7x-unsealed" };
/** W7-G's report contract (scripts/w7/collect-evidence.ts): the six K runs, by role. */
type ParityRole = (typeof PARITY_RUN_ROLES)[number];
/** The parts of §4 W7-X, each recorded once it completed (any other ends in the report's `skippedParts`). */
const PARTS = [
  "seed",
  "capture-A",
  "backfill",
  "capture-B",
  "live-writes",
  "shadow-apply",
  "live-clean",
  "capture-C",
  "blocked-no-seal",
  "blocked-not-ready",
  "injected-drift",
  "fixture-a-clean",
  "sequence-gap",
  "read-golden",
] as const;
type Part = (typeof PARTS)[number];

const LABELS = ["A1", "A2", "A3", "C1", "C2", "C3"] as const;
const ids = Object.fromEntries(LABELS.map((l) => [l, randomUUID()])) as Record<(typeof LABELS)[number], string>;
const ACTIVE = [ids.A1, ids.A2, ids.A3];
const CONTROL = [ids.C1, ids.C2, ids.C3];
const SEEDED = [...ACTIVE, ...CONTROL];

/**
 * The platform-app build record the driver AND K's CLI run from: platform-app's own `target/w7k/classpath.txt` (W7-K's
 * `LearningParityClasspathExportTest`). `W7_X_CLASSPATH_FILE` may name another record of a platform-app build (local
 * verification on a private build tree); the evidence collector removes every `W7_*` variable it does not set, so the
 * evidence run always uses the checkout's own record. A missing record FAILS (T17).
 */
const classpathFile = process.env.W7_X_CLASSPATH_FILE ? path.resolve(process.env.W7_X_CLASSPATH_FILE) : undefined;

const istanbulToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const xDir = process.env.W7_X_EVIDENCE_DIR ? path.resolve(process.env.W7_X_EVIDENCE_DIR) : fs.mkdtempSync(path.join(os.tmpdir(), "w7x-evidence-"));
const xRel = (file: string) => `${path.basename(xDir)}/${file}`;

let driver: LearningDriver | undefined;
let ready: LearningDriverReady;
let stack: NodeStack | undefined;
let databases: Record<Variant, { jdbcUrl: string; postgresUrl: string }>;
const lrn: Partial<Record<Variant, postgres.Sql>> = {};
let fixtureA: FixtureView;
let topics: CorpusTopics;
const seeded: Record<string, SeededLearner> = {};
let live: LiveWriteLog | undefined;
const captures: Partial<Record<"A" | "B" | "C", Capture>> = {};
const completed = new Set<Part>();
const parityRuns: Partial<Record<ParityRole, string>> = {};
let backfillSummary: { parked: number; skipped: number; quarantined: number; completedCheckpoints: number } | null = null;
let untouched: { userId: string; conceptId: string; topicKey: string } | null = null;

type ParityLearner = {
  userId: string;
  status: string;
  conceptStatus: string | null;
  findings: Array<{ check: string; ref: string; detail: string }>;
  formulaChecked: number;
  formulaNotApplicable: number;
};
type ParityReport = {
  schema: string;
  verdict: string;
  profile: string;
  compared: number;
  legacyLearners: number;
  notCompared: Record<string, number>;
  lagging: number;
  incident: number;
  mismatched: number;
  globalFindingCount: number;
  conceptSection: string;
  learners: ParityLearner[];
  learnersTruncated: boolean;
};

const sql = (v: Variant): postgres.Sql => {
  const s = lrn[v];
  if (!s) throw new Error(`no connection to the ${v} platform database`);
  return s;
};

/** W7-K's operator CLI through its TS launcher, writing `<xDir>/k-<role>.json`. */
async function parity(role: ParityRole, variant: Variant, extra: string[] = []): Promise<{ run: LearningParityRun; report: ParityReport }> {
  const out = path.join(xDir, `k-${role}.json`);
  const db = databases[variant].jdbcUrl;
  const run = await runLearningParity(
    [
      "--baseline-url", stack!.progressBaseUrl,
      "--learning-jdbc-url", db, "--learning-user", ready.learningRole,
      "--curriculum-jdbc-url", db, "--curriculum-user", ready.curriculumRole,
      "--ke-jdbc-url", db, "--ke-user", ready.keRole,
      "--consumer", ready.consumer,
      "--out", out,
      "--test-profile",
      "--page-size", "20",
      "--lag-retries", "2",
      ...(classpathFile ? ["--classpath-file", classpathFile] : []),
      ...extra,
    ],
    {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      KPSS_PLATFORM_LEARNING_BASELINE_CREDENTIAL: ready.baselineCredential,
      KPSS_LEARNING_PARITY_DB_PASSWORD: ready.rolePassword,
      KPSS_CURRICULUM_PARITY_DB_PASSWORD: ready.rolePassword,
      KPSS_KE_PARITY_DB_PASSWORD: ready.rolePassword,
    },
  );
  expect(fs.existsSync(out), `${role}: no K report written\n${run.stderr}`).toBe(true);
  parityRuns[role] = xRel(`k-${role}.json`);
  return { run, report: JSON.parse(fs.readFileSync(out, "utf8")) as ParityReport };
}

function learnerEntry(report: ParityReport, userId: string): ParityLearner {
  const l = report.learners.find((x) => x.userId === userId);
  if (!l) throw new Error(`learner ${userId} is not in the K report`);
  return l;
}

function brief(report: ParityReport): string {
  return JSON.stringify(
    { verdict: report.verdict, compared: report.compared, notCompared: report.notCompared, conceptSection: report.conceptSection, learners: report.learners.map((l) => ({ u: l.userId, s: l.status, c: l.conceptStatus, f: l.findings.slice(0, 6) })) },
    null,
    1,
  );
}

async function drain(variant: Variant): Promise<Record<string, unknown>> {
  return driver!.send({ cmd: "drain", variant, maxPasses: 60 });
}

async function startApp(variant: Variant, backfill: boolean, http: boolean): Promise<void> {
  await driver!.send({ cmd: "startApp", variant, http, ...(backfill ? { runKey: RUN_KEY[variant], baselineUrl: stack!.progressBaseUrl } : {}) });
}

function takeCapture(): Promise<Capture> {
  return capture(SEEDED, {
    springBaseUrl: ready.springBaseUrl,
    readApiBaseUrl: stack!.readApiBaseUrl,
    readApiToSpringCredential: ready.readApiCredential,
    coreToSpringCredential: ready.coreCredential,
    coreToReadApiCredential: NODE_CREDENTIALS.coreToReadApi,
    tokenFor: async (userId) => String((await driver!.send({ cmd: "token", userId })).token),
  });
}

async function liveTailRows(variant: Variant, userId: string): Promise<number> {
  const [r] = await sql(variant)<{ n: number }[]>`
    SELECT (SELECT count(*) FROM learning.learning_evidence WHERE user_id = ${userId}::uuid AND origin = 'LIVE_TAIL')
         + (SELECT count(*) FROM learning.legacy_study_session WHERE user_id = ${userId}::uuid AND origin = 'LIVE_TAIL')
         + (SELECT count(*) FROM learning.legacy_sr_item WHERE user_id = ${userId}::uuid AND origin = 'LIVE_TAIL')
         + (SELECT count(*) FROM learning.legacy_sr_review WHERE user_id = ${userId}::uuid AND origin = 'LIVE_TAIL')
         + (SELECT count(*) FROM learning.legacy_wrong_answer WHERE user_id = ${userId}::uuid AND origin = 'LIVE_TAIL')
         + (SELECT count(*) FROM learning.legacy_topic_progress WHERE user_id = ${userId}::uuid AND origin = 'LIVE_TAIL') AS n`;
  return Number(r!.n);
}

/**
 * Every outbox-shaped table of one database (any schema; a table whose name contains `outbox` and that has an
 * `event_type` column — the foundation `public.platform_outbox`, each context's `<ctx>.platform_outbox`,
 * `account_lifecycle.outbox`, progress-api's `domain_outbox`, …), with its count of `learning.*` rows. Discovered from the
 * catalog, so an outbox a later migration adds is covered too.
 */
async function learningOutboxRows(db: postgres.Sql): Promise<Record<string, number>> {
  const tables = await db<{ s: string; t: string }[]>`
    SELECT c.table_schema AS s, c.table_name AS t FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name AND tb.table_type = 'BASE TABLE'
    WHERE c.column_name = 'event_type' AND c.table_name LIKE '%outbox%'
      AND c.table_schema NOT IN ('pg_catalog', 'information_schema')
    ORDER BY 1, 2`;
  const out: Record<string, number> = {};
  for (const { s, t } of tables) {
    const [{ n }] = (await db`SELECT count(*)::int AS n FROM ${db(s)}.${db(t)} WHERE event_type LIKE 'learning.%'`) as unknown as { n: number }[];
    out[`${s}.${t}`] = Number(n);
  }
  return out;
}

async function conceptRowCount(variant: Variant): Promise<number> {
  const [r] = await sql(variant)<{ n: number }[]>`
    SELECT (SELECT count(*) FROM learning.global_learner_knowledge) + (SELECT count(*) FROM learning.glk_contributor)
         + (SELECT count(*) FROM learning.global_sr_state) + (SELECT count(*) FROM learning.sr_merge_audit)
         + (SELECT count(*) FROM learning.preparation_concept_progress) AS n`;
  return Number(r!.n);
}

function writeReport(): void {
  const report: Omit<W7XReport, "parityRuns" | "backfill"> & { parityRuns: Partial<Record<ParityRole, string>>; backfill: W7XReport["backfill"] } = {
    schema: W7X_REPORT_SCHEMA,
    seededLearners: { count: SEEDED.length, ids: [...SEEDED] },
    activeSet: [...ACTIVE],
    controlSet: [...CONTROL],
    backfill: backfillSummary ?? { parked: -1, skipped: -1, quarantined: -1, completedCheckpoints: -1 },
    historicalSnapshot: {
      captures: { A: captures.A ? digests(captures.A) : {}, B: captures.B ? digests(captures.B) : {}, C: captures.C ? digests(captures.C) : {} },
    },
    untouchedFanInCase: untouched,
    parityRuns,
    skippedParts: PARTS.filter((p) => !completed.has(p)),
  };
  fs.mkdirSync(xDir, { recursive: true });
  fs.writeFileSync(path.join(xDir, "x-report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

describe("W7-X Learning cross-runtime shadow e2e (progress-api → facts → relay → platform backbone → Spring shadow + backfill → parity CLI)", () => {
  beforeAll(async () => {
    const runtime = learningDriverPrerequisites(classpathFile);
    // T17: a missing prerequisite FAILS the run (never a skip)
    if ("missing" in runtime) throw new Error(`${TAG} cannot run: ${runtime.missing}`);
    driver = await LearningDriver.start(runtime);
    ready = driver.ready;

    const provisioned = (await driver.send({ cmd: "provision", learners: SEEDED })) as unknown as {
      databases: Record<Variant, { jdbcUrl: string; postgresUrl: string }>;
      backboneUrl: string;
    };
    databases = provisioned.databases;
    for (const v of VARIANTS) lrn[v] = postgres(localOnly(databases[v].postgresUrl), { max: 2, onnotice: () => undefined });
    fixtureA = ((await driver.send({ cmd: "fixture" })) as unknown as { ready: FixtureView }).ready;
    topics = pickCorpusTopics(fixtureA);

    stack = await NodeStack.start({
      adminUrl: ready.adminUrl,
      platformBackboneUrl: provisioned.backboneUrl,
      springBaseUrl: ready.springBaseUrl,
      readApiToPlatformCredential: ready.readApiCredential,
      platformLearningCredential: ready.baselineCredential,
      today: istanbulToday,
    });

    // ---- seed (real routes) → the read path current (Spring = read-api's platform source) → capture A ---------------
    const plans = corpusPlans(ids, topics);
    for (const plan of plans) seeded[plan.label] = await seedLearner(stack, plan);
    completed.add("seed");
    await startApp("READY", false, true);
    await stack.pumpReadPath();
    const boot = await stack.bootstrapReadApi(SEEDED);
    for (const [user, bySource] of Object.entries(boot)) {
      for (const [source, status] of Object.entries(bySource)) expect(status, `read-api bootstrap ${source} of ${user}`).not.toMatch(/fail/i);
    }
    await stack.pumpReadPath();
    // the seed facts reach the platform backbone BEFORE the backfill: the shadow must treat them as snapshot-covered
    await stack.relayPlatform();
    captures.A = await takeCapture();
    completed.add("capture-A");

    // ---- the Spring backfill (W7-H's runner) at the captured watermarks, in all three databases -----------------------
    await driver.send({ cmd: "stopApp", variant: "READY" });
    await startApp("UNSEALED", true, false);
    await startApp("NOT_READY", true, false);
    await startApp("READY", true, true); // READY keeps the fixed port: Spring routes + read-api's platform source
  }, 1_500_000);

  afterAll(async () => {
    try {
      writeReport();
    } finally {
      await Promise.allSettled(VARIANTS.map((v) => lrn[v]?.end({ timeout: 2 })));
      await stack?.close();
      await driver?.stop();
    }
  }, 300_000);

  it("the backfill ran at the captured watermarks: parked 0, skipped 0, quarantined 0, every seeded learner completed (all three databases)", async () => {
    const legacy = await stack!.progressSql<{ user_id: string; lfs: string; sss: string; ris: string }[]>`
      SELECT u.user_id::text AS user_id,
             coalesce((SELECT last_sequence FROM learning_fact_stream l WHERE l.user_id = u.user_id), 0)::text AS lfs,
             coalesce((SELECT last_sequence FROM study_session_stream s WHERE s.user_id = u.user_id), 0)::text AS sss,
             coalesce((SELECT last_sequence FROM review_item_stream r WHERE r.user_id = u.user_id), 0)::text AS ris
      FROM (SELECT DISTINCT user_id FROM study_sessions) u`;
    expect(new Set(legacy.map((r) => r.user_id))).toEqual(new Set(SEEDED));
    for (const v of VARIANTS) {
      const [run] = await sql(v)<{ status: string; imported_count: number; rejected_count: number }[]>`
        SELECT status, imported_count, rejected_count FROM learning.learning_backfill_run WHERE run_key = ${RUN_KEY[v]}`;
      expect(run, `${v} backfill run`).toMatchObject({ status: "completed", imported_count: SEEDED.length, rejected_count: 0 });
      const checkpoints = await sql(v)<{ user_id: string; status: string; rejection_reason: string | null; watermark: Record<string, number> }[]>`
        SELECT user_id::text AS user_id, status, rejection_reason, watermark FROM learning.learning_backfill_checkpoint WHERE run_key = ${RUN_KEY[v]}`;
      expect(checkpoints.map((c) => c.status).sort(), `${v} checkpoints`).toEqual(SEEDED.map(() => "completed"));
      expect(new Set(checkpoints.map((c) => c.user_id))).toEqual(new Set(SEEDED));
      for (const c of checkpoints) {
        const l = legacy.find((x) => x.user_id === c.user_id)!;
        const w = typeof c.watermark === "string" ? (JSON.parse(c.watermark) as Record<string, number>) : c.watermark;
        expect({ lfs: Number(w.learningFactStream), sss: Number(w.studySessionStream), ris: Number(w.reviewItemStream) }, `${v} watermark of ${c.user_id}`).toEqual({
          lfs: Number(l.lfs),
          sss: Number(l.sss),
          ris: Number(l.ris),
        });
        expect(Number(w.learningFactStream)).toBeGreaterThan(0);
      }
      const [{ n: unmapped }] = (await sql(v)`SELECT count(*)::int AS n FROM learning.learning_unmapped WHERE run_key = ${RUN_KEY[v]}`) as unknown as { n: number }[];
      expect(unmapped, `${v} quarantined rows`).toBe(0);
      if (v === "READY") {
        const reasons = (r: string) => checkpoints.filter((c) => c.status === "rejected" && c.rejection_reason === r).length;
        backfillSummary = {
          parked: reasons("NO_BASELINE") + reasons("ELIGIBILITY_NOT_ESTABLISHED"),
          skipped: reasons("INELIGIBLE"),
          quarantined: reasons("INTEGRITY_VIOLATION") + unmapped,
          completedCheckpoints: checkpoints.filter((c) => c.status === "completed").length,
        };
      }
      // the baseline import carries the §M32 provenance and no LIVE_TAIL row yet
      for (const user of SEEDED) expect(await liveTailRows(v, user), `${v}: no LIVE_TAIL row before the live writes`).toBe(0);
    }
    expect(backfillSummary).toEqual({ parked: 0, skipped: 0, quarantined: 0, completedCheckpoints: SEEDED.length });
    // concept rows only where readiness is READY (T9)
    expect(await conceptRowCount("READY")).toBeGreaterThan(0);
    expect(await conceptRowCount("NOT_READY")).toBe(0);
    expect(await conceptRowCount("UNSEALED")).toBe(0);
    completed.add("backfill");
  }, 120_000);

  it("capture B right after the backfill equals capture A byte for byte for every seeded learner (Wave-7-only actions change nothing)", async () => {
    await stack!.pumpReadPath();
    captures.B = await takeCapture();
    for (const user of SEEDED) {
      for (const route of SNAPSHOT_ROUTE_KEYS) {
        expect(captures.A![user]![route].status, `${route} answered for ${user}`).toBe(200);
        expect(captures.B[user]![route], `capture B = A: ${route} of ${user}`).toEqual(captures.A![user]![route]);
      }
      // non-vacuity: learner-home is scoped to the learner's real migrated baseline Preparation and serves ready tiles
      const baseline = captures.A![user]![ROUTE.baseline].body as { preparationId?: string };
      const home = captures.A![user]![ROUTE.home].body as { preparationId?: string; tiles?: Record<string, { status: string }> };
      expect(baseline.preparationId, `baseline Preparation of ${user}`).toMatch(/^[0-9a-f-]{36}$/);
      expect(home.preparationId, `learner-home scope of ${user}`).toBe(baseline.preparationId);
      expect(Object.values(home.tiles ?? {}).some((t) => t.status === "ready"), `learner-home tiles of ${user}`).toBe(true);
    }
    completed.add("capture-B");
  }, 120_000);

  it("live writes of every kind on the active set reach the Spring shadow: ≥ 1 LIVE_TAIL row per active learner, no learning.* outbox row anywhere", async () => {
    live = await liveWrites(stack!, seeded, topics);
    expect(live.steps.length).toBeGreaterThanOrEqual(12);
    completed.add("live-writes");
    await stack!.pumpReadPath();
    const relayed = await stack!.relayPlatform();
    expect(relayed.published).toBeGreaterThan(0);
    for (const v of VARIANTS) {
      const d = await drain(v);
      expect(d, `${v} drain`).toMatchObject({ incidents: 0, failed: 0, pending: 0, backlog: 0, notReady: 0, unattributable: 0 });
      expect(Number(d.applied), `${v} applied facts`).toBeGreaterThan(0);
      expect(Number(d.snapshotCovered), `${v} seed facts below the watermark`).toBeGreaterThan(0);
    }
    for (const user of ACTIVE) expect(await liveTailRows("READY", user), `LIVE_TAIL rows of active learner ${user}`).toBeGreaterThan(0);
    for (const user of CONTROL) expect(await liveTailRows("READY", user), `no LIVE_TAIL row for control learner ${user}`).toBe(0);
    // no learning.* fact exists anywhere (the shadow never emits; T2 / D-W7-17): every outbox table of progress-api's
    // database, of the backbone database and of each Spring platform database (the foundation `public.platform_outbox`
    // and every context outbox the platform migrations create), plus the backbone itself
    const progressOutboxes = await learningOutboxRows(stack!.progressSql);
    expect(Object.keys(progressOutboxes), "progress-api's domain_outbox is among the scanned tables").toContain("public.domain_outbox");
    expect(progressOutboxes, "no learning.* row in any progress-api outbox").toEqual(Object.fromEntries(Object.keys(progressOutboxes).map((k) => [k, 0])));
    const backboneOutboxes = await learningOutboxRows(stack!.platformSql);
    expect(backboneOutboxes, "no learning.* row in any outbox of the backbone database").toEqual(Object.fromEntries(Object.keys(backboneOutboxes).map((k) => [k, 0])));
    const [{ n: backbone }] = (await stack!.platformSql`SELECT count(*)::int AS n FROM platform_event_backbone WHERE event_type LIKE 'learning.%'`) as unknown as { n: number }[];
    expect(backbone).toBe(0);
    for (const v of VARIANTS) {
      const platformOutboxes = await learningOutboxRows(sql(v));
      // non-vacuity: the foundation outbox and the per-context outboxes are scanned
      for (const t of ["public.platform_outbox", "preparation.platform_outbox", "curriculum_registry.platform_outbox", "knowledge_engine.platform_outbox", "account_lifecycle.outbox"]) {
        expect(Object.keys(platformOutboxes), `${v}: ${t} is among the scanned outboxes`).toContain(t);
      }
      expect(platformOutboxes, `${v}: no learning.* row in any Spring platform outbox`).toEqual(Object.fromEntries(Object.keys(platformOutboxes).map((k) => [k, 0])));
      const [{ t }] = (await sql(v)`SELECT to_regclass('learning.platform_outbox')::text AS t`) as unknown as { t: string | null }[];
      expect(t, `${v}: no learning.platform_outbox`).toBeNull();
    }
    completed.add("shadow-apply");
  }, 600_000);

  it("K's live run is CLEAN: compared = the seeded set, notCompared all zero, lagging 0; formula checked on cron-written topics only", async () => {
    const { run, report } = await parity("live-clean", "READY", ["--record"]);
    expect(run.code, `${run.stderr}\n${brief(report)}`).toBe(0);
    expect(report.verdict).toBe("CLEAN");
    expect(report.learnersTruncated).toBe(false);
    expect(report.compared).toBe(SEEDED.length);
    expect(new Set(report.learners.filter((l) => l.status === "CLEAN").map((l) => l.userId))).toEqual(new Set(SEEDED));
    expect(Object.values(report.notCompared).every((n) => n === 0)).toBe(true);
    expect([report.lagging, report.incident, report.mismatched, report.globalFindingCount]).toEqual([0, 0, 0, 0]);
    expect(run.result?.reportId).toMatch(/^[0-9a-f-]{36}$/);
    // T20: A1's cron-written topics are formula-checked; A2's stale topic and A3's imported topics are not applicable
    expect(learnerEntry(report, ids.A1).formulaChecked).toBeGreaterThan(0);
    expect(learnerEntry(report, ids.A2).formulaNotApplicable).toBeGreaterThan(0);
    expect(learnerEntry(report, ids.A3).formulaNotApplicable).toBeGreaterThanOrEqual(live!.a3ImportedTopicKeys.length);
    for (const l of report.learners) expect(l.findings, l.userId).toEqual([]);
    completed.add("live-clean");
  }, 300_000);

  it("capture C: the control set equals A on all three routes, the Preparation routes equal A for every learner, an active learner's learner-home changed", async () => {
    await stack!.pumpReadPath();
    captures.C = await takeCapture();
    for (const user of SEEDED) {
      for (const route of SNAPSHOT_ROUTE_KEYS) {
        expect(captures.C[user]![route].status, `${route} answered for ${user}`).toBe(200);
        if (CONTROL.includes(user) || route !== ROUTE.home) {
          expect(captures.C[user]![route], `capture C = A: ${route} of ${user}`).toEqual(captures.A![user]![route]);
        }
      }
    }
    const changed = ACTIVE.filter((u) => captures.C![u]![ROUTE.home].sha256 !== captures.A![u]![ROUTE.home].sha256);
    expect(changed.length, "an active learner's learner-home changed (the read-api consumer ran)").toBeGreaterThan(0);
    completed.add("capture-C");
  }, 120_000);

  it("concept section BLOCKED_MAPPING with no seal (NO_EFFECTIVE_MAPPING) and with fixture (b) (NOT_READY), mapping-independent checks CLEAN", async () => {
    for (const [role, variant, reason] of [
      ["blocked-no-seal", "UNSEALED", "NO_EFFECTIVE_MAPPING"],
      ["blocked-not-ready", "NOT_READY", "NOT_READY"],
    ] as const) {
      const { run, report } = await parity(role, variant);
      expect(run.code, `${role}: ${run.stderr}\n${brief(report)}`).toBe(0);
      expect(report.verdict).toBe("CLEAN");
      expect(report.compared).toBe(SEEDED.length);
      expect(report.conceptSection).toBe("BLOCKED_MAPPING");
      for (const l of report.learners) {
        expect(l.status, `${role} ${l.userId}`).toBe("BLOCKED_MAPPING");
        expect(l.conceptStatus, `${role} ${l.userId}`).toBe(`BLOCKED_MAPPING:${reason}`);
        expect(l.findings).toEqual([]);
      }
      expect(await conceptRowCount(variant), `${variant}: zero concept-keyed rows`).toBe(0);
      completed.add(role);
    }
  }, 300_000);

  it("one injected drift (a mirrored mastery value) is MISMATCH, and the restored state is CLEAN again", async () => {
    const victim = ids.C2;
    const [row] = await sql("READY")<{ topic_key: string }[]>`
      SELECT min(topic_key) AS topic_key FROM learning.legacy_topic_progress WHERE user_id = ${victim}::uuid`;
    expect(row?.topic_key).toBeTruthy();
    await sql("READY")`UPDATE learning.legacy_topic_progress SET mastery_score = mastery_score + 1 WHERE user_id = ${victim}::uuid AND topic_key = ${row!.topic_key}`;
    let drift: { run: LearningParityRun; report: ParityReport };
    try {
      drift = await parity("injected-drift", "READY");
    } finally {
      await sql("READY")`UPDATE learning.legacy_topic_progress SET mastery_score = mastery_score - 1 WHERE user_id = ${victim}::uuid AND topic_key = ${row!.topic_key}`;
    }
    expect(drift.run.code, drift.run.stderr).toBe(1);
    expect(drift.report.verdict).toBe("MISMATCH");
    expect(drift.report.mismatched).toBe(1);
    const v = learnerEntry(drift.report, victim);
    expect(v.status).toBe("MISMATCH");
    expect(v.findings.map((f) => f.check)).toContain("MASTERY_EXACT");
    for (const other of SEEDED.filter((u) => u !== victim)) expect(learnerEntry(drift.report, other).status, other).toBe("CLEAN");
    completed.add("injected-drift");
  }, 300_000);

  it("fixture (a): CLEAN with concept section CLEAN — 1:1 / 1:N / N:1 concepts touched, the untouched N:1 fan-in topic reads is_completed = false with the whole fan-in", async () => {
    const { run, report } = await parity("fixture-a-clean", "READY");
    expect(run.code, `${run.stderr}\n${brief(report)}`).toBe(0);
    expect(report.verdict).toBe("CLEAN");
    expect(report.profile).toBe("TEST_PROFILE");
    expect(report.conceptSection).toBe("CLEAN");
    expect(report.compared).toBe(SEEDED.length);
    for (const l of report.learners) {
      expect(l.status, l.userId).toBe("CLEAN");
      expect(l.conceptStatus, l.userId).toBe("READY");
    }

    // the seeded learners touch a 1:1, a 1:N and an N:1 concept (GLK / concept-progress rows exist for each)
    const oneToNConcepts = [...topics.oneToN.conceptIds];
    const touched = [topics.oneToOneConcept, ...oneToNConcepts, topics.nToOneConcept];
    for (const concept of touched) {
      const [{ n }] = (await sql("READY")`SELECT count(*)::int AS n FROM learning.preparation_concept_progress WHERE concept_id = ${concept}::uuid`) as unknown as { n: number }[];
      expect(n, `concept-progress rows of concept ${concept}`).toBeGreaterThan(0);
    }
    // a 1:N topic's GLK contributor rows carry fan_out = n
    const fanOuts = await sql("READY")<{ fan_out: number }[]>`
      SELECT DISTINCT c.fan_out FROM learning.glk_contributor c
      JOIN learning.global_learner_knowledge g ON g.derivation_id = c.derivation_id
      WHERE c.legacy_topic_key = ${topics.oneToN.topicKey}`;
    expect(fanOuts.map((f) => Number(f.fan_out))).toEqual([oneToNConcepts.length]);

    // the untouched fan-in topic (C1: every N:1 fan-in topic completed but one, which has no legacy row)
    const untouchedTopic = topics.nToOne[topics.nToOne.length - 1]!;
    const [pcp] = await sql("READY")<{ is_completed: boolean; contributing_topic_ids: string[]; rule_id: string; origin: string }[]>`
      SELECT is_completed, contributing_topic_ids::text[] AS contributing_topic_ids, rule_id, origin
      FROM learning.preparation_concept_progress WHERE user_id = ${ids.C1}::uuid AND concept_id = ${topics.nToOneConcept}::uuid`;
    expect(pcp, "C1's concept-progress row of the N:1 concept").toBeDefined();
    expect(pcp!.is_completed).toBe(false);
    expect(pcp!.rule_id).toBe("prep-concept-progress-v1");
    expect(new Set(pcp!.contributing_topic_ids)).toEqual(new Set(topics.nToOne.map((t) => t.curriculumTopicId)));
    expect(pcp!.contributing_topic_ids).toHaveLength(topics.nToOne.length);
    expect(pcp!.contributing_topic_ids).toContain(untouchedTopic.curriculumTopicId);
    const completedRows = await stack!.progressSql<{ topic_id: string; is_completed: boolean }[]>`
      SELECT topic_id, is_completed FROM user_topic_progress WHERE user_id = ${ids.C1}::uuid`;
    for (const t of topics.nToOne.slice(0, -1)) expect(completedRows.find((r) => r.topic_id === t.topicKey)?.is_completed, t.topicKey).toBe(true);
    expect(completedRows.some((r) => r.topic_id === untouchedTopic.topicKey)).toBe(false);
    const [{ n: contributorRows }] = (await sql("READY")`
      SELECT count(*)::int AS n FROM learning.glk_contributor c
      JOIN learning.global_learner_knowledge g ON g.derivation_id = c.derivation_id
      WHERE g.user_id = ${ids.C1}::uuid AND c.legacy_topic_key = ${untouchedTopic.topicKey}`) as unknown as { n: number }[];
    expect(contributorRows, "the untouched topic contributes to no GLK row").toBe(0);
    untouched = { userId: ids.C1, conceptId: topics.nToOneConcept, topicKey: untouchedTopic.topicKey };

    // Global SR (non-vacuity of K's GSR_STATE / GSR_DUE_SET comparison, which is silent when both sides are empty).
    // (1) Spring holds exactly one clock for every (learner, concept) that a legacy SR item resolves to — derived here
    //     independently from progress-api's own sr_items (konu → its topic, yanlis → its wrong answer's topic) and the
    //     fixture-(a) topic → concept map; (one clock per key is the primary key itself).
    const conceptsOfTopic = new Map(fixtureA.topics.filter((t) => t.disposition === "mapped").map((t) => [t.topicKey, t.conceptIds]));
    const legacyItems = await stack!.progressSql<{ user_id: string; topic: string | null }[]>`
      SELECT i.user_id::text AS user_id, CASE WHEN i.ref_type = 'konu' THEN i.topic_id ELSE w.topic_id END AS topic
      FROM sr_items i LEFT JOIN wrong_answers w ON w.id = i.wrong_answer_id
      WHERE i.user_id = ANY(${SEEDED}::uuid[])`;
    const gsrRows = await sql("READY")<{ user_id: string; concept_id: string; schedule_status: string; current_step: number | null; next_review_date: string | null; lapse_count: number }[]>`
      SELECT user_id::text AS user_id, concept_id::text AS concept_id, schedule_status, current_step::int AS current_step,
             next_review_date::text AS next_review_date, lapse_count
      FROM learning.global_sr_state WHERE user_id = ANY(${SEEDED}::uuid[])`;
    for (const user of SEEDED) {
      const want = new Set(legacyItems.filter((i) => i.user_id === user && i.topic).flatMap((i) => [...(conceptsOfTopic.get(i.topic!) ?? [])]));
      const have = new Set(gsrRows.filter((r) => r.user_id === user).map((r) => r.concept_id));
      expect(want.size, `legacy SR items of ${user} resolve to concepts`).toBeGreaterThan(0);
      expect(have, `global_sr_state concepts of ${user}`).toEqual(want);
    }
    const gsrOf = (user: string, concept: string) => {
      const row = gsrRows.find((r) => r.user_id === user && r.concept_id === concept);
      expect(row, `global_sr_state of (${user}, ${concept})`).toBeDefined();
      return row!;
    };
    // (2) A1's 1:1 concept: its only contributor was the step-30 `aktif` item (ACTIVE at the baseline), graduated by the
    //     live `hatirladim` review → GRADUATED, step 30, no due date (in no due set)
    expect(gsrOf(ids.A1, topics.oneToOneConcept)).toMatchObject({ schedule_status: "GRADUATED", current_step: 30, next_review_date: null });
    // C2's 1:1 concept: a `kalici` item since the seed → GRADUATED from the baseline
    expect(gsrOf(ids.C2, topics.oneToOneConcept)).toMatchObject({ schedule_status: "GRADUATED", current_step: 30, next_review_date: null });
    // C1's 1:1 concept: one `aktif` step-7 item → ACTIVE, anchored at that item's due date
    const [c1Item] = await stack!.progressSql<{ due: string }[]>`
      SELECT next_review_date::text AS due FROM sr_items WHERE user_id = ${ids.C1}::uuid AND ref_type = 'konu' AND topic_id = ${topics.oneToOne.topicKey}`;
    expect(gsrOf(ids.C1, topics.oneToOneConcept)).toMatchObject({ schedule_status: "ACTIVE", current_step: 7, next_review_date: c1Item!.due });
    // (3) the due window K compares (today .. today + 30) is not empty on the Spring side, and holds no graduated concept
    const dueWithin30 = gsrRows.filter((r) => r.schedule_status === "ACTIVE" && r.next_review_date !== null && r.next_review_date <= utcDate(30));
    expect(dueWithin30.length, "ACTIVE clocks due within the K due-set window").toBeGreaterThan(0);
    expect(dueWithin30.some((r) => r.user_id === ids.C1 && r.concept_id === topics.oneToOneConcept)).toBe(true);
    expect(gsrRows.filter((r) => r.schedule_status !== "ACTIVE").every((r) => r.next_review_date === null)).toBe(true);
    completed.add("fixture-a-clean");
  }, 300_000);

  it("one deliberately skipped fact → SEQUENCE_GAP after the hold bound; K reports the halted learner (INCIDENT, STREAM_HALTED)", async () => {
    const victim = ids.A1;
    const topic = seeded.A1!.plan.sessions[0]!.topic;
    for (const q of [9, 11]) {
      await stack!.asLearner(victim, "POST", "/v1/study-sessions", { subjectId: topic.subjectKey, topicId: topic.topicKey, questionCount: q, correct: q - 2, wrong: 2, blank: 0, durationMin: 10 });
    }
    const undelivered = await stack!.progressSql<{ event_id: string; v: number }[]>`
      SELECT o.event_id::text AS event_id, (o.envelope ->> 'aggregateVersion')::int AS v
      FROM domain_outbox o
      WHERE o.aggregate_type = 'learner_learning_facts' AND o.aggregate_id = ${victim}
        AND NOT EXISTS (SELECT 1 FROM domain_outbox_platform_delivery d WHERE d.event_id = o.event_id)
      ORDER BY v`;
    expect(undelivered.length).toBeGreaterThanOrEqual(2);
    // the skipped fact: recorded as delivered without ever being published
    await stack!.progressSql`INSERT INTO domain_outbox_platform_delivery (event_id, delivered_at) VALUES (${undelivered[0]!.event_id}::uuid, NOW())`;
    const relayed = await stack!.relayPlatform();
    expect(relayed.published).toBe(undelivered.length - 1);
    const passes = await driver!.send({ cmd: "drainOnce", variant: "READY", passes: 25 });
    expect(Number(passes.incidents), JSON.stringify(passes)).toBe(1);
    expect(Number(passes.held)).toBeGreaterThan(0);
    const incidents = await sql("READY")<{ kind: string; stream_position: string | null }[]>`
      SELECT kind, stream_position::text AS stream_position FROM learning.learning_parity_incident WHERE user_id = ${victim}::uuid`;
    expect(incidents.map((i) => i.kind)).toEqual(["SEQUENCE_GAP"]);
    const [cursor] = await sql("READY")<{ status: string }[]>`
      SELECT status FROM learning.learning_apply_cursor WHERE consumer_name = ${ready.consumer} AND stream_key::text = ${victim}`; // one cursor per learner, keyed by the learner id
    expect(cursor?.status).toBe("HALTED");

    const { run, report } = await parity("sequence-gap", "READY");
    expect(run.code, run.stderr).toBe(1);
    expect(report.verdict).toBe("INCIDENT");
    const halted = learnerEntry(report, victim);
    expect(halted.status).toBe("INCIDENT");
    expect(halted.findings.map((f) => f.check)).toContain("STREAM_HALTED");
    expect(halted.findings.find((f) => f.check === "STREAM_HALTED")?.detail).toContain("kind=SEQUENCE_GAP");
    for (const other of SEEDED.filter((u) => u !== victim)) expect(learnerEntry(report, other).status, other).toBe("CLEAN");
    completed.add("sequence-gap");
  }, 300_000);

  it("W7-B's read golden is still green on the same PostgreSQL 17 server (unmodified progress-api read handlers)", async () => {
    const name = `w7x_read_golden_${randomUUID().replace(/-/g, "").slice(0, 8)}`;
    const admin = postgres(localOnly(ready.adminUrl), { max: 1, onnotice: () => undefined });
    try {
      await admin.unsafe(`CREATE DATABASE ${name}`);
    } finally {
      await admin.end({ timeout: 2 });
    }
    const url = new URL(ready.adminUrl);
    url.pathname = `/${name}`;
    const goldenSql = postgres(localOnly(url.toString()), { max: 5, onnotice: () => undefined });
    const app = createGoldenProgressApp(goldenSql);
    try {
      await runProgressMigrations(goldenSql);
      const { port } = await app.server.listen(0, "127.0.0.1");
      const actual = await seedAndCaptureLegacyReads(`http://127.0.0.1:${port}`);
      const golden = JSON.parse(
        fs.readFileSync(path.resolve(__dirname, "../../services/progress-api/src/__tests__/fixtures/w7-progress-read-golden.json"), "utf8"),
      ) as GoldenCapture;
      expect(diffCaptures(golden, actual)).toEqual([]);
    } finally {
      await app.close();
      await goldenSql.end({ timeout: 2 });
    }
    completed.add("read-golden");
  }, 300_000);
});
