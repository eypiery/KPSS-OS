/**
 * W5-I — the Knowledge Engine CROSS-RUNTIME SHADOW E2E (WAVE5_EXECUTION_BRIEF §4 "W5-I"; exit: a clean parity report
 * over the full corpus). Every hop is the production module, on real PostgreSQL 17:
 *
 *   Core (this process): ALL 28 ops of the closed `KeAuthoringOp` enum through the REAL Core services
 *     (`createTestWiring`, real Drizzle repositories, the W5-D1/D2 fact producer, actors bound with `withKeActor`; plus
 *     the three role-ungated ops unbound — brief §7 W3-4), incl. merge / split / redirect, promote (and a REJECTED
 *     promote, W2-4; the D5 block promote after its page), review rework, the RFC walked to release
 *   → `ke_authoring_fact` → the REAL relay (`drainKeAuthoringFacts`, src/application/ke-authoring-relay.ts)
 *   → `platform_event_backbone` (created by the REAL Spring foundation `PostgresEventBackbone`)
 *   → Spring: the REAL, deliberately unwired shadow consumer, assembled like an operator entry point would
 *     (`KeShadowRuntimeGuard.verify`, then `KeShadowConsumer.create` over a narrow read-only backbone role), drains into a
 *     Knowledge Engine datastore migrated with the REAL committed migrations and backfilled at watermark 0 by the REAL
 *     W5-F backfill from the REAL Core snapshot export
 *   → parity: the operator entry point `KeParityCli` (via `scripts/ke/run-parity.ts`) runs `KeParityReconciler` against
 *     the Core authoring-snapshot export at W (Spring never connects to Core), records a `parity_report` row through the
 *     runtime role and writes the deterministic JSON artifact.
 *
 * Then the INJECTED DRIFTS — a Core row, a Spring row and a content body (Core's published block body and a Spring
 * ContentVersion body) — are each detected with the drifted table and key named, and the restored state is CLEAN again.
 *
 * The Spring half is a test-only Java child process (`KeShadowE2EDriver`, src/test/w5-ke-shadow-e2e/spring-driver.ts)
 * that owns the Spring suite's PostgreSQL 17 Testcontainers container; this file creates its own throwaway Core database
 * (`core_ke_test_i_*`) in that container, so it never touches a shared or non-local database (everything is local and
 * removed with the container). SKIPPED with the reason printed when the Knowledge Engine build has not recorded its
 * classpath (`mvnw -pl platform-knowledge-engine -am verify`) or no Docker engine answers.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { KE_AUTHORING_OPS } from "@kpss/contracts";
import { drainKeAuthoringFacts } from "@/application/ke-authoring-relay";
import { kePostgresJsRunner, type KeSqlRunner } from "@/lib/knowledge-engine/authoring-snapshot";
import { applyCoreMigrations, localOnly, supabaseStubs } from "@/test/__tests__/cross-runtime/core-db";
import { exportKeAuthoringSnapshotToDirectory } from "../../scripts/ke/export-authoring-snapshot";
import { KE_PASSWORD_ENV, resolveKeJavaRuntime, runKeParity } from "../../scripts/ke/run-parity";
import { ACTORS, ID, runScenario, seed, seedRoles, type ScenarioDeps } from "./w5-ke-shadow-e2e/scenario";
import { SpringDriver, dockerAvailable, type DriverReady } from "./w5-ke-shadow-e2e/spring-driver";
import { w5KeShadowE2ePrecondition } from "./w5-ke-shadow-e2e/required-mode";

// NOTE: nothing imported statically may load `@/db/client` / `@/lib/env` — the shared pool is built AFTER
// `DATABASE_URL` points at this file's throwaway Core database (beforeAll).

const KE_EVENT_TYPE = "knowledge_engine.legacy.mutation_recorded";
const runtime = resolveKeJavaRuntime();
const precondition = w5KeShadowE2ePrecondition(runtime, dockerAvailable(), process.env);
if (precondition.kind === "skip") console.warn(`[w5-ke-shadow-e2e] SKIPPED: ${precondition.reason}`);
const suiteDescribe = precondition.kind === "skip" ? describe.skipIf(true) : describe;

type ParityFinding = { category: string; table: string; key: string; detail: string };
type ParityJson = {
  verdict: string;
  watermark: number;
  spring: { watermarkSource: string; watermark: number; unresolvedActorCount: number; parityIncidentCount: number };
  tables: { table: string; policy: string; equal: boolean; coreRows: number }[];
  contentVersions: { origin: string; bodyHashMatches: boolean; artifactKind: string }[];
  publishedHeads: { artifactKind: string; artifactId: string; matches: boolean }[];
  governance: { aspect: string; key: string; core: string | null; matches: boolean }[];
  transitions: { kind: string; subject: string; core: string[]; matches: boolean }[];
  drifts: ParityFinding[];
  knownDifferences: ParityFinding[];
};

let driver: SpringDriver | undefined;
let ready: DriverReady;
let workDir = "";
let coreSql: postgres.Sql;
let backboneSql: postgres.Sql;
let core: KeSqlRunner;
let closeSharedPools: (() => Promise<void>) | undefined;
let factCount = 0;
let snapshotW = "";
let previousDatabaseUrl: string | undefined;
let previousReadUrl: string | undefined;
let exportCounter = 0;

function withDatabase(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

/** A fresh export of the Core snapshot (the W5-E exporter, page files) into a new directory under the work dir. */
async function exportSnapshot(label: string): Promise<{ dir: string; watermark: number }> {
  exportCounter += 1;
  const dir = path.join(workDir, `${String(exportCounter).padStart(2, "0")}-${label}`);
  const summary = await exportKeAuthoringSnapshotToDirectory(core, dir);
  return { dir, watermark: summary.watermark };
}

/** The parity CLI through the TS launcher; the password only through the environment. */
function parity(args: string[]) {
  return runKeParity(args, { ...process.env, [KE_PASSWORD_ENV]: ready.runtimePassword });
}

async function reconcile(dir: string): Promise<{ verdict: string; artifactSha256: string; report: ParityJson }> {
  const r = await driver!.send({ cmd: "reconcile", dir });
  return r as unknown as { verdict: string; artifactSha256: string; report: ParityJson };
}

suiteDescribe("W5-I Knowledge Engine cross-runtime shadow e2e (Core op → fact → relay → backbone → Spring shadow → parity)", () => {
  beforeAll(async () => {
    if (precondition.kind === "fail") {
      throw new Error(`W5_KE_SHADOW_E2E_REQUIRED=1: ${precondition.reason}`);
    }
    if ("missing" in runtime) return;
    workDir = fs.mkdtempSync(path.join(os.tmpdir(), "w5i-ke-e2e-"));
    driver = await SpringDriver.start(runtime);
    ready = driver.ready;

    // ---- a throwaway Core database in the driver's PostgreSQL 17 container ------------------------------------------
    const coreName = `core_ke_test_i_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const admin = postgres(localOnly(ready.adminUrl), { max: 1, onnotice: () => undefined });
    try {
      await admin.unsafe(`CREATE DATABASE ${coreName}`);
    } finally {
      await admin.end({ timeout: 1 });
    }
    const coreUrl = localOnly(withDatabase(ready.adminUrl, coreName));
    coreSql = postgres(coreUrl, { max: 2, prepare: false, onnotice: () => undefined });
    core = kePostgresJsRunner(coreSql);
    await supabaseStubs(coreSql);
    const migrations = await applyCoreMigrations(coreSql);
    expect(migrations).toBeGreaterThanOrEqual(55);
    const { seedValidationRegistry } = await import("@/db/seed/knowledge-engine/validation-registry.seed");
    await seedValidationRegistry(drizzle(coreSql));
    backboneSql = postgres(localOnly(ready.backboneUrl), { max: 1, prepare: false, onnotice: () => undefined });

    // ---- the Core services, bound to that database only --------------------------------------------------------------
    previousDatabaseUrl = process.env.DATABASE_URL;
    previousReadUrl = process.env.DATABASE_READ_URL;
    process.env.DATABASE_URL = coreUrl;
    delete process.env.DATABASE_READ_URL;
    const [{ createTestWiring }, { withKeActor }, { formatEntityRef }, { pgClient }] = await Promise.all([
      import("@/services/knowledge-engine/drizzle/__tests__/wiring"),
      import("@/application/ke-authoring-facts"),
      import("@/services/knowledge-engine/drizzle/entity-ref"),
      import("@/db/pg-client"),
    ]);
    closeSharedPools = () => pgClient.end({ timeout: 1 });
    const [{ db }] = (await pgClient.unsafe("select current_database() as db")) as unknown as { db: string }[];
    expect(db).toBe(coreName);

    const exec: ScenarioDeps["exec"] = async (query, params = []) =>
      Array.from((await coreSql.unsafe(query, [...params] as postgres.ParameterOrJSON<never>[])) as Iterable<Record<string, unknown>>);

    // ---- pre-op state → snapshot at W=0 → the REAL W5-F backfill ------------------------------------------------------
    await seedRoles({ exec });
    await seed({ exec });
    const w0 = await exportSnapshot("w0");
    expect(w0.watermark).toBe(0);
    const backfilled = await driver.send({ cmd: "backfill", dir: w0.dir, runKey: "w5i-e2e-w0" });
    expect(backfilled.outcome).toBe("COMPLETED");
    expect(backfilled.watermark).toBe(0);
    expect(backfilled.roleGrantsInserted).toBe(Object.keys(ACTORS).length);
    expect(Number(backfilled.contentVersionsMinted)).toBeGreaterThan(0);

    // ---- every op through the real Core services --------------------------------------------------------------------
    const outcome = await runScenario({
      exec,
      withKeActor: withKeActor as unknown as ScenarioDeps["withKeActor"],
      services: createTestWiring().services as unknown as ScenarioDeps["services"],
      formatEntityRef: formatEntityRef as unknown as ScenarioDeps["formatEntityRef"],
    });
    expect(outcome.refusals).toBeGreaterThanOrEqual(8);
    const [{ n }] = (await coreSql`select count(*)::int as n from ke_authoring_fact`) as unknown as { n: number }[];
    factCount = n;
    // the union of the two corpus scripts: 42 graph-op facts (W5-G1 script) + 28 review / governance facts (W5-G2 script)
    expect(factCount).toBeGreaterThanOrEqual(70);
    console.info(`[w5-ke-shadow-e2e] ${factCount} Core facts from ${outcome.steps} bound steps, ${outcome.refusals} refused attempts (no fact)`);

    // ---- the relay → the platform backbone ----------------------------------------------------------------------------
    const relayed = await drainKeAuthoringFacts(core, kePostgresJsRunner(backboneSql));
    expect(relayed.halt).toBeNull();
    expect(relayed.busy).toBe(false);
    expect(relayed.published).toBe(factCount);

    const wN = await exportSnapshot("wN");
    expect(wN.watermark).toBe(factCount);
    snapshotW = wN.dir;
  }, 900_000);

  afterAll(async () => {
    try {
      await closeSharedPools?.();
      await coreSql?.end({ timeout: 1 });
      await backboneSql?.end({ timeout: 1 });
    } finally {
      if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousDatabaseUrl;
      if (previousReadUrl !== undefined) process.env.DATABASE_READ_URL = previousReadUrl;
      await driver?.stop(); // drops the Spring databases; the container (and the Core database in it) goes with the JVM
      if (workDir) fs.rmSync(workDir, { recursive: true, force: true });
    }
  }, 120_000);

  it("Core emitted a gapless fact stream covering all 28 ops, and the relay put every fact on the backbone", async () => {
    const ops = (await coreSql`select payload_op from (select envelope->'payload'->>'op' as payload_op from ke_authoring_fact) f group by payload_op`) as unknown as {
      payload_op: string;
    }[];
    expect(new Set(ops.map((o) => o.payload_op))).toEqual(new Set(KE_AUTHORING_OPS));
    expect(KE_AUTHORING_OPS).toHaveLength(28);
    const [{ max, unresolved }] = (await coreSql`
      select max(sequence)::int as max,
             count(*) filter (where envelope->'payload'->'generated'->>'actorSource' = 'unresolved')::int as unresolved
      from ke_authoring_fact`) as unknown as { max: number; unresolved: number }[];
    expect(max).toBe(factCount);
    expect(unresolved).toBe(3);
    const [{ onBackbone }] = (await backboneSql`select count(*)::int as "onBackbone" from platform_event_backbone where event_type = ${KE_EVENT_TYPE}`) as unknown as {
      onBackbone: number;
    }[];
    expect(onBackbone).toBe(factCount);
  });

  it("the unwired shadow consumer drains every fact and the operator parity report over the full corpus is CLEAN", async () => {
    const drained = await driver!.send({ cmd: "drain" });
    expect(drained).toMatchObject({
      applied: factCount,
      actorUnresolved: 3,
      incidents: 0,
      failed: 0,
      streamHalted: false,
      notReady: false,
      appliedSequence: factCount,
      backlog: 0,
    });

    const artifact = path.join(workDir, "parity-clean.json");
    const run = await parity([
      "--snapshot-dir",
      snapshotW,
      "--ke-jdbc-url",
      ready.keJdbcUrl,
      "--ke-user",
      ready.runtimeUser,
      "--out",
      artifact,
      "--record",
    ]);
    expect(run.stderr).toBe("");
    expect(run.code).toBe(0);
    const result = run.result as { verdict: string; watermark: number; driftCount: number; artifactSha256: string; reportId: string };
    expect(result.verdict).toBe("CLEAN");
    expect(result.watermark).toBe(factCount);
    expect(result.driftCount).toBe(0);
    expect(result.reportId).toMatch(/^[0-9a-f-]{36}$/);

    const state = await driver!.send({ cmd: "state" });
    expect(state.cursor).toMatchObject({ appliedSequence: factCount, status: "active", appliedCount: factCount, unresolvedActorCount: 3 });
    expect(state).toMatchObject({ parityIncidents: 0, parityReports: 1, receipts: factCount });

    const text = fs.readFileSync(artifact, "utf-8");
    expect((await import("node:crypto")).createHash("sha256").update(text, "utf-8").digest("hex")).toBe(result.artifactSha256);
    const report = JSON.parse(text) as ParityJson;
    expect(report.verdict).toBe("CLEAN");
    expect(report.drifts).toEqual([]);
    expect(report.spring).toMatchObject({ watermarkSource: "apply_cursor", watermark: factCount, unresolvedActorCount: 3, parityIncidentCount: 0 });
    expect(report.tables).toHaveLength(32);
    for (const t of report.tables.filter((x) => x.policy === "STRICT")) expect(t.equal, t.table).toBe(true);
    for (const table of ["concept", "concept_redirect", "concept_lifecycle_event", "fact_node_version", "block_version", "page_block", "edge", "review_record", "rfc", "governance_event", "audit_log"]) {
      expect(report.tables.find((t) => t.table === table)?.coreRows, table).toBeGreaterThan(0);
    }
    expect(report.contentVersions.length).toBeGreaterThan(0);
    expect(report.contentVersions.every((c) => c.bodyHashMatches)).toBe(true);
    expect(new Set(report.contentVersions.map((c) => c.origin))).toEqual(new Set(["MIGRATION_BASELINE", "LEGACY_SHADOW"]));
    expect(new Set(report.contentVersions.map((c) => c.artifactKind))).toEqual(new Set(["concept", "fact_node", "block", "page"]));
    expect(report.publishedHeads.length).toBeGreaterThan(0);
    expect(report.publishedHeads.every((h) => h.matches)).toBe(true);
    expect(report.governance.some((g) => g.aspect === "rfc.stage" && g.core === "release")).toBe(true);
    expect(report.governance.every((g) => g.matches)).toBe(true);
    const reviews = report.transitions.filter((g) => g.kind === "review_record");
    expect(reviews.some((g) => g.core.some((step) => step.includes("|rework|")))).toBe(true);
    expect(report.transitions.some((g) => g.kind === "concept_lifecycle_event" && g.core.some((step) => step.endsWith("|merge")))).toBe(true);
    expect(report.transitions.every((g) => g.matches)).toBe(true);
  }, 600_000);

  it("a re-run (the optional pre-rebase check, W6-3: no drain, no record) is deterministic and changes nothing", async () => {
    const a = await parity(["--snapshot-dir", snapshotW, "--ke-jdbc-url", ready.keJdbcUrl, "--ke-user", ready.runtimeUser, "--out", path.join(workDir, "a.json")]);
    const b = await parity(["--snapshot-dir", snapshotW, "--ke-jdbc-url", ready.keJdbcUrl, "--ke-user", ready.runtimeUser, "--out", path.join(workDir, "b.json")]);
    expect(a.code).toBe(0);
    expect(b.code).toBe(0);
    expect(a.result?.reportId).toBeNull();
    expect(b.result?.artifactSha256).toBe(a.result?.artifactSha256);
    expect(fs.readFileSync(path.join(workDir, "a.json"), "utf-8")).toBe(fs.readFileSync(path.join(workDir, "b.json"), "utf-8"));
    const state = await driver!.send({ cmd: "state" });
    expect(state).toMatchObject({ parityReports: 1, receipts: factCount });
  }, 300_000);

  it("injected drift — a Core row, a Spring row, a Core content body and a Spring content body — is always detected and named", async () => {
    const conceptKey = JSON.stringify({ id: ID.conceptWinner });

    // (1) a Core row drifts (no fact: the watermark does not move)
    const [{ short_definition: original }] = (await coreSql`select short_definition from concept where id = ${ID.conceptWinner}`) as unknown as {
      short_definition: string;
    }[];
    await coreSql`update concept set short_definition = ${`${original} (drift)`} where id = ${ID.conceptWinner}`;
    let coreDrift: Awaited<ReturnType<typeof reconcile>>;
    let driftedDir: string;
    try {
      const drifted = await exportSnapshot("core-row-drift");
      expect(drifted.watermark).toBe(factCount);
      driftedDir = drifted.dir;
      coreDrift = await reconcile(drifted.dir);
    } finally {
      await coreSql`update concept set short_definition = ${original} where id = ${ID.conceptWinner}`;
    }
    expect(coreDrift.verdict).toBe("DRIFT");
    expect(coreDrift.report.drifts).toContainEqual({ category: "ROW_HASH_MISMATCH", table: "concept", key: conceptKey, detail: "the row hashes differ" });
    expect(coreDrift.report.drifts.some((f) => f.category === "PUBLISHED_HEAD_MISMATCH" && f.key === `concept:${ID.conceptWinner}`)).toBe(true);

    // ... and the OPERATOR path (run-parity.ts -> KeParityCli) reports the same drift: exit 1, verdict DRIFT, no row recorded
    const driftArtifact = path.join(workDir, "parity-drift.json");
    const cliDrift = await parity(["--snapshot-dir", driftedDir, "--ke-jdbc-url", ready.keJdbcUrl, "--ke-user", ready.runtimeUser, "--out", driftArtifact]);
    expect(cliDrift.stderr).toBe("");
    expect(cliDrift.code).toBe(1);
    const cliResult = cliDrift.result as { verdict: string; watermark: number; driftCount: number; reportId: string | null };
    expect(cliResult).toMatchObject({ verdict: "DRIFT", watermark: factCount, reportId: null });
    expect(cliResult.driftCount).toBeGreaterThan(0);
    expect(cliResult.driftCount).toBe(coreDrift.report.drifts.length);
    const cliReport = JSON.parse(fs.readFileSync(driftArtifact, "utf-8")) as ParityJson;
    expect(cliReport.verdict).toBe("DRIFT");
    expect(cliReport.drifts).toContainEqual({ category: "ROW_HASH_MISMATCH", table: "concept", key: conceptKey, detail: "the row hashes differ" });
    expect(await driver!.send({ cmd: "state" })).toMatchObject({ parityReports: 1 });

    // (2) Core's published content body drifts (the seeded block's published 2.0.0 body)
    const versionKey = JSON.stringify({ block_id: ID.blockPublished, version: "2.0.0" });
    const [{ body }] = (await coreSql`select body::text as body from block_version where block_id = ${ID.blockPublished} and version = '2.0.0'`) as unknown as {
      body: string;
    }[];
    await coreSql`update block_version set body = jsonb_set(body, '{w5iDrift}', 'true') where block_id = ${ID.blockPublished} and version = '2.0.0'`;
    let bodyDrift: Awaited<ReturnType<typeof reconcile>>;
    try {
      bodyDrift = await reconcile((await exportSnapshot("core-body-drift")).dir);
    } finally {
      await coreSql.unsafe("update block_version set body = $1::jsonb where block_id = $2 and version = '2.0.0'", [body, ID.blockPublished]);
    }
    expect(bodyDrift.report.drifts).toContainEqual({ category: "ROW_HASH_MISMATCH", table: "block_version", key: versionKey, detail: "the row hashes differ" });
    expect(bodyDrift.report.drifts.some((f) => f.category === "PUBLISHED_HEAD_MISMATCH" && f.key === `block:${ID.blockPublished}`)).toBe(true);

    // (3) a Spring row drifts
    await driver!.send({ cmd: "ownerUpdate", sql: `update knowledge_engine.concept set short_definition = short_definition || ' (drift)' where id = '${ID.conceptWinner}'` });
    let springDrift: Awaited<ReturnType<typeof reconcile>>;
    try {
      springDrift = await reconcile(snapshotW);
    } finally {
      await driver!.send({ cmd: "ownerUpdate", sql: `update knowledge_engine.concept set short_definition = left(short_definition, length(short_definition) - 8) where id = '${ID.conceptWinner}'` });
    }
    expect(springDrift.verdict).toBe("DRIFT");
    expect(springDrift.report.drifts).toContainEqual({ category: "ROW_HASH_MISMATCH", table: "concept", key: conceptKey, detail: "the row hashes differ" });

    // (4) a Spring ContentVersion body drifts (append-only evidence: forged as a superuser in replica mode)
    const cv = (await driver!.send({
      cmd: "ownerQuery",
      sql: `select id::text as id, artifact_kind, artifact_id::text as artifact_id, publish_sequence::text as seq, body::text as body
            from knowledge_engine.content_version where artifact_kind = 'block' and artifact_id = '${ID.blockPublished}' order by publish_sequence desc limit 1`,
    })) as unknown as { rows: { id: string; artifact_kind: string; artifact_id: string; seq: string; body: string }[] };
    const head = cv.rows[0]!;
    const forged = JSON.parse(head.body) as Record<string, unknown>;
    forged.scope = "KPSS/tr-TR-drift";
    await driver!.send({ cmd: "forgeContentBody", id: head.id, body: JSON.stringify(forged) });
    let cvDrift: Awaited<ReturnType<typeof reconcile>>;
    try {
      cvDrift = await reconcile(snapshotW);
    } finally {
      await driver!.send({ cmd: "forgeContentBody", id: head.id, body: head.body });
    }
    expect(cvDrift.report.drifts).toContainEqual({
      category: "CONTENT_VERSION_HASH_MISMATCH",
      table: "content_version",
      key: `block:${ID.blockPublished}#${head.seq}`,
      detail: "content_hash is not the hash of the stored body",
    });

    // restored: CLEAN again, at the same watermark
    const restored = await reconcile((await exportSnapshot("restored")).dir);
    expect(restored.report.drifts).toEqual([]);
    expect(restored.verdict).toBe("CLEAN");
  }, 600_000);

  it("the launcher refuses a non-local URL or a missing password before anything is spawned", async () => {
    const base = ["--snapshot-dir", snapshotW, "--ke-user", ready.runtimeUser, "--out", path.join(workDir, "refused.json")];
    const nonLocal = await parity([...base, "--ke-jdbc-url", "jdbc:postgresql://db.example.com:5432/ke"]);
    expect(nonLocal.code).toBe(2);
    expect(nonLocal.stderr).toContain("non-local host");
    expect(nonLocal.stderr).not.toContain("db.example.com");
    const redirected = await parity([...base, "--ke-jdbc-url", "jdbc:postgresql://127.0.0.1:5432/ke?PGHOST=db.example.com&PGPORT=5432"]);
    expect(redirected.code).toBe(2);
    expect(redirected.stderr).toContain("allow-list");
    expect(redirected.stderr).not.toContain("db.example.com");
    const noPassword = await runKeParity([...base, "--ke-jdbc-url", ready.keJdbcUrl], { PATH: process.env.PATH });
    expect(noPassword.code).toBe(2);
    expect(noPassword.stderr).toContain(KE_PASSWORD_ENV);
    expect(fs.existsSync(path.join(workDir, "refused.json"))).toBe(false);
  });
});
