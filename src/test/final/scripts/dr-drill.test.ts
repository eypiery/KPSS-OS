import fs from "node:fs";
import path from "node:path";
import type { spawnSync } from "node:child_process";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  DR_DOCKER_POSTGRES_IMAGE,
  DR_RPO_RTO_DISCLAIMER,
  DR_SCRATCH_PG_PORT,
  DR_TIMING_LABEL,
  FORBIDDEN_MIRROR_PG_PORT,
  assertSafeDrillPair,
  buildPgToolInvocation,
  buildScratchTargetUrl,
  compareDatabaseSnapshots,
  computePkChecksumSha256,
  createPostgresDrillDriver,
  resolveDrTopologyDatabases,
  resolvePgToolRunner,
  rewriteLoopbackUrlForDocker,
  runDrDrill,
  selectPostgres17Container,
  type DatabaseSnapshot,
  type DrTopologyDatabase,
  type DrillDriver,
} from "../../../../scripts/final/dr-drill";
import { REPO_ROOT, buildStackTopology } from "../../../../scripts/final/stack-topology.mjs";
import { CURRENT_LOGICAL_DATABASES } from "../../migration/restore/database-inventory";

function makeSnapshot(dbId: string, rows: Array<{ id: number; payload: string }>): DatabaseSnapshot {
  const pkColumns = ["id"];
  return {
    databaseId: dbId,
    tables: [
      {
        schema: "public",
        tableName: "items",
        columns: [
          { columnName: "id", dataType: "integer", isNullable: "NO" },
          { columnName: "payload", dataType: "text", isNullable: "YES" },
        ],
        constraints: [{ constraintName: "items_pkey", constraintType: "PRIMARY KEY" }],
        rowCount: rows.length,
        pkColumns,
        pkChecksumSha256: computePkChecksumSha256(rows, pkColumns),
        samplePkCount: rows.length,
      },
    ],
  };
}

describe("FP-DR: Final Phase DR restore drill", () => {
  it("1. refuses a non-loopback source or target and refuses mirror port 54371", () => {
    expect(DR_SCRATCH_PG_PORT).not.toBe(FORBIDDEN_MIRROR_PG_PORT);
    expect(DR_SCRATCH_PG_PORT).not.toBe(3000);

    // Non-loopback source
    expect(() =>
      assertSafeDrillPair(
        "postgresql://postgres:pw@db.example.com:5432/kpss_core_db",
        `postgresql://postgres:pw@127.0.0.1:${DR_SCRATCH_PG_PORT}/kpss_dr_scratch_core`,
        true,
      ),
    ).toThrow(/FINAL_STACK_NON_LOOPBACK/);

    // Non-loopback target
    expect(() =>
      assertSafeDrillPair(
        "postgresql://postgres:pw@127.0.0.1:43110/kpss_core_db",
        "postgresql://postgres:pw@10.0.0.5:5432/kpss_dr_scratch_core",
        true,
      ),
    ).toThrow(/FINAL_STACK_NON_LOOPBACK/);

    // Known production ref
    expect(() =>
      assertSafeDrillPair(
        "postgresql://postgres:pw@127.0.0.1:43110/kpss_core_db",
        "postgresql://postgres:pw@db.kqovzwfxnwrjhzqddpoc.supabase.co:5432/postgres",
        true,
      ),
    ).toThrow(/known production project reference/i);

    // Mirror live-PG port 54371 refused on source and target
    expect(() =>
      assertSafeDrillPair(
        "postgresql://postgres:pw@127.0.0.1:54371/postgres",
        `postgresql://postgres:pw@127.0.0.1:${DR_SCRATCH_PG_PORT}/kpss_dr_scratch_core`,
        true,
      ),
    ).toThrow(/54371/);

    expect(() =>
      assertSafeDrillPair(
        "postgresql://postgres:pw@127.0.0.1:43110/kpss_core_db",
        "postgresql://postgres:pw@127.0.0.1:54371/kpss_dr_scratch_core",
        true,
      ),
    ).toThrow(/54371/);
  });

  it("2. refuses target == source (both identical string and identical host/port/db)", async () => {
    const sameUrl = `postgresql://postgres:pw@127.0.0.1:${DR_SCRATCH_PG_PORT}/kpss_dr_scratch_core`;
    expect(() => assertSafeDrillPair(sameUrl, sameUrl, true)).toThrow(/identical|self-restoration/i);

    expect(() =>
      assertSafeDrillPair(
        `postgresql://user1:pw1@127.0.0.1:${DR_SCRATCH_PG_PORT}/kpss_dr_scratch_core`,
        `postgresql://user2:pw2@127.0.0.1:${DR_SCRATCH_PG_PORT}/kpss_dr_scratch_core`,
        true,
      ),
    ).toThrow(/identical/i);

    const db: DrTopologyDatabase = {
      id: "core-db",
      dbName: "kpss_dr_scratch_core_db",
      hostPort: DR_SCRATCH_PG_PORT,
      sourceUrl: `postgresql://postgres:pw@127.0.0.1:${DR_SCRATCH_PG_PORT}/kpss_dr_scratch_core_db`,
    };
    const report = await runDrDrill({
      databases: [db],
      confirmScratchOptIn: true,
      scratchPort: DR_SCRATCH_PG_PORT,
      dryRun: true,
    });
    expect(report.status).toBe("FAIL");
    expect(report.results[0]?.status).toBe("REJECTED_SAFETY_VIOLATION");
  });

  it("3. drilled DB set equals the full stack-topology DB set (including notifications-db, read-api-db, event-backbone-db, spring-db)", async () => {
    const topology = buildStackTopology({});
    const resolved = resolveDrTopologyDatabases();

    const topologyIds = new Set(topology.databases.map((d: { id: string }) => d.id));
    const resolvedIds = new Set(resolved.map((d) => d.id));
    expect(resolvedIds).toEqual(topologyIds);

    // Must cover every logical DB from database-inventory.ts plus the extra compose/override DBs
    for (const inv of CURRENT_LOGICAL_DATABASES) {
      expect(resolvedIds.has(inv.id)).toBe(true);
    }
    expect(resolvedIds.has("notifications-db")).toBe(true);
    expect(resolvedIds.has("read-api-db")).toBe(true);
    expect(resolvedIds.has("event-backbone-db")).toBe(true);
    expect(resolvedIds.has("platform-backbone-db")).toBe(true);
    expect(resolvedIds.has("spring-db")).toBe(true);

    const stubDriver: DrillDriver = {
      async dumpDatabase(db) {
        return `-- clean dump for ${db.id}\nCREATE TABLE public.items (id integer PRIMARY KEY, payload text);`;
      },
      async restoreToScratch() {},
      async inspectDatabase(dbId) {
        return makeSnapshot(dbId, [
          { id: 1, payload: "ok-1" },
          { id: 2, payload: "ok-2" },
        ]);
      },
    };

    const report = await runDrDrill({
      databases: resolved,
      confirmScratchOptIn: true,
      driver: stubDriver,
    });

    expect(report.status).toBe("PASS");
    expect(report.totalDatabases).toBe(topology.databases.length);
    expect(report.passedDatabases).toBe(topology.databases.length);
    expect(new Set(report.results.map((r) => r.databaseId))).toEqual(topologyIds);
    // Credentials must always be redacted in output
    for (const r of report.results) {
      expect(r.sourceRedacted).not.toContain("password");
      expect(r.targetRedacted).not.toContain("kpss_dr_scratch_pw");
    }
  });

  it("4. a corrupted scratch row fails parity (negative control)", async () => {
    const sourceSnap = makeSnapshot("planner-db", [
      { id: 1, payload: "alpha" },
      { id: 2, payload: "beta" },
    ]);
    const corruptedScratchSnap = makeSnapshot("planner-db", [
      { id: 1, payload: "alpha" },
      { id: 2, payload: "CORRUPTED" },
    ]);

    const directParity = compareDatabaseSnapshots(sourceSnap, corruptedScratchSnap);
    expect(directParity.ok).toBe(false);
    expect(directParity.mismatches.some((m) => m.category === "PK_CHECKSUM_MISMATCH")).toBe(true);

    const testDb: DrTopologyDatabase = {
      id: "planner-db",
      dbName: "kpss_planner_db",
      hostPort: 5437,
      sourceUrl: "postgresql://kpss_planner_user:pw@127.0.0.1:5437/kpss_planner_db",
    };
    const scratchUrl = buildScratchTargetUrl(testDb);

    const corruptingDriver: DrillDriver = {
      async dumpDatabase() {
        return "CREATE TABLE public.items (id integer PRIMARY KEY, payload text);";
      },
      async restoreToScratch() {},
      async inspectDatabase(dbId, connectionUrl) {
        if (connectionUrl === scratchUrl) return corruptedScratchSnap;
        return sourceSnap;
      },
    };

    const report = await runDrDrill({
      databases: [testDb],
      confirmScratchOptIn: true,
      driver: corruptingDriver,
    });

    expect(report.status).toBe("FAIL");
    expect(report.failedDatabases).toBe(1);
    expect(report.results[0]?.status).toBe("FAIL");
    expect(report.results[0]?.parity.ok).toBe(false);
    expect(report.results[0]?.parity.mismatches[0]?.category).toBe("PK_CHECKSUM_MISMATCH");
  });

  it("5. labels all timings as LOCAL_PROCEDURE_TIME and 'not provider RPO/RTO (§O37)'", async () => {
    const report = await runDrDrill({
      confirmScratchOptIn: true,
      dryRun: true,
    });

    expect(report.timingLabel).toBe(DR_TIMING_LABEL);
    expect(report.rpoRtoDisclaimer).toBe(DR_RPO_RTO_DISCLAIMER);
    expect(report.timingLabel).toBe("LOCAL_PROCEDURE_TIME");
    expect(report.rpoRtoDisclaimer).toBe("not provider RPO/RTO (§O37)");
    expect(report.o37PostureReference.timingLabel).toBe("LOCAL_PROCEDURE_TIME");
    expect(report.o37PostureReference.disclaimer).toBe("not provider RPO/RTO (§O37)");
    for (const r of report.results) {
      expect(r.timingLabel).toBe("LOCAL_PROCEDURE_TIME");
      expect(r.rpoRtoDisclaimer).toBe("not provider RPO/RTO (§O37)");
    }
  });

  it("6. dr-drill.ts contains no identifier or string literal ending in DATABASE_URL and no dynamic process.env access (D-FP-17)", () => {
    const filePath = path.join(REPO_ROOT, "scripts", "final", "dr-drill.ts");
    const sourceText = fs.readFileSync(filePath, "utf8");
    const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true);

    const violations: string[] = [];

    function visit(node: ts.Node): void {
      if (ts.isIdentifier(node) && node.text.endsWith("DATABASE_URL")) {
        violations.push(`Identifier ending in DATABASE_URL: ${node.text}`);
      }
      if (
        (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
        node.text.endsWith("DATABASE_URL")
      ) {
        violations.push(`String literal ending in DATABASE_URL: ${node.text}`);
      }
      if (
        ts.isElementAccessExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) &&
        node.expression.expression.text === "process" &&
        node.expression.name.text === "env" &&
        !ts.isStringLiteral(node.argumentExpression) &&
        !ts.isNoSubstitutionTemplateLiteral(node.argumentExpression)
      ) {
        violations.push(`Dynamic process.env access: ${node.getText(sourceFile)}`);
      }
      ts.forEachChild(node, visit);
    }

    visit(sourceFile);
    expect(violations).toEqual([]);
  });

  it("7. uses host pg_dump/psql directly when present on PATH or explicitly overridden", async () => {
    const calls: Array<{ cmd: string; args: string[]; input?: string }> = [];
    const hostPresentSpawn = ((cmd: string, args: readonly string[] = [], opts?: { input?: string }) => {
      calls.push({ cmd, args: [...args], input: opts?.input });
      if (args[0] === "--version") {
        return { status: 0, stdout: "pg_dump (PostgreSQL) 17.2\n", stderr: "" };
      }
      return { status: 0, stdout: "-- host dump\n", stderr: "" };
    }) as unknown as typeof spawnSync;

    const driver = createPostgresDrillDriver({
      platform: "win32",
      spawnFn: hostPresentSpawn,
      execAdminSql: async () => {},
    });

    const coreDb: DrTopologyDatabase = {
      id: "core-db",
      dbName: "kpss_core_db",
      hostPort: 43110,
      sourceUrl: "postgresql://postgres:pw@127.0.0.1:43110/kpss_core_db",
    };

    const dump = await driver.dumpDatabase(coreDb);
    expect(dump).toBe("-- host dump\n");
    expect(calls[0]).toEqual({ cmd: "pg_dump", args: ["--version"], input: undefined });
    expect(calls[1]?.cmd).toBe("pg_dump");
    expect(calls[1]?.args).toContain("--schema=public");
    expect(calls[1]?.args).toContain("postgresql://postgres:pw@127.0.0.1:43110/kpss_core_db");
    expect(calls.some((c) => c.cmd === "docker")).toBe(false);

    // Explicit pgDumpBin / psqlBin runs directly without probing PATH or Docker
    const explicitCalls: Array<{ cmd: string; args: string[]; input?: string }> = [];
    const explicitSpawn = ((cmd: string, args: readonly string[] = [], opts?: { input?: string }) => {
      explicitCalls.push({ cmd, args: [...args], input: opts?.input });
      return { status: 0, stdout: "-- explicit dump\n", stderr: "" };
    }) as unknown as typeof spawnSync;

    const explicitDriver = createPostgresDrillDriver({
      pgDumpBin: "C:\\pg17\\bin\\pg_dump.exe",
      psqlBin: "C:\\pg17\\bin\\psql.exe",
      platform: "win32",
      spawnFn: explicitSpawn,
      execAdminSql: async () => {},
    });
    await explicitDriver.dumpDatabase(coreDb);
    await explicitDriver.restoreToScratch(
      coreDb,
      `postgresql://postgres:pw@localhost:${DR_SCRATCH_PG_PORT}/kpss_dr_scratch_core_db`,
      "SELECT 1;",
    );
    expect(explicitCalls).toEqual([
      {
        cmd: "C:\\pg17\\bin\\pg_dump.exe",
        args: ["--no-owner", "--no-privileges", "--format=plain", "--schema=public", coreDb.sourceUrl],
        input: undefined,
      },
      {
        cmd: "C:\\pg17\\bin\\psql.exe",
        args: [
          `postgresql://postgres:pw@localhost:${DR_SCRATCH_PG_PORT}/kpss_dr_scratch_core_db`,
          "-v",
          "ON_ERROR_STOP=1",
          "-q",
        ],
        input: "SELECT 1;",
      },
    ]);
  });

  it("8. falls back to Docker on Windows when pg_dump/psql are missing (DR_PG_CONTAINER, auto-detected postgres:17, ephemeral run) and rewrites loopback URLs", async () => {
    // 8a. Explicit DR_PG_CONTAINER -> docker exec -i <container> ...
    const prevContainer = process.env.DR_PG_CONTAINER;
    process.env.DR_PG_CONTAINER = "kpss-custom-pg17";
    try {
      const execCalls: Array<{ cmd: string; args: string[]; input?: string }> = [];
      const missingHostSpawn = ((cmd: string, args: readonly string[] = [], opts?: { input?: string }) => {
        execCalls.push({ cmd, args: [...args], input: opts?.input });
        if (cmd === "pg_dump" || cmd === "psql") {
          const err = Object.assign(new Error(`spawnSync ${cmd} ENOENT`), { code: "ENOENT" });
          return { status: null, stdout: "", stderr: "", error: err };
        }
        return { status: 0, stdout: "-- docker exec dump\n", stderr: "" };
      }) as unknown as typeof spawnSync;

      const driver = createPostgresDrillDriver({
        platform: "win32",
        spawnFn: missingHostSpawn,
        execAdminSql: async () => {},
      });
      const db: DrTopologyDatabase = {
        id: "planner-db",
        dbName: "kpss_planner_db",
        hostPort: 5437,
        sourceUrl: "postgresql://kpss_planner_user:pw@127.0.0.1:5437/kpss_planner_db",
      };
      const out = await driver.dumpDatabase(db);
      expect(out).toBe("-- docker exec dump\n");
      expect(execCalls[1]).toEqual({
        cmd: "docker",
        args: [
          "exec",
          "-i",
          "kpss-custom-pg17",
          "pg_dump",
          "--no-owner",
          "--no-privileges",
          "--format=plain",
          "postgresql://kpss_planner_user:pw@host.docker.internal:5437/kpss_planner_db",
        ],
        input: undefined,
      });

      const targetUrl = `postgresql://postgres:pw@localhost:${DR_SCRATCH_PG_PORT}/kpss_dr_scratch_planner_db`;
      await driver.restoreToScratch(db, targetUrl, "CREATE TABLE t(id int);");
      expect(execCalls[3]).toEqual({
        cmd: "docker",
        args: [
          "exec",
          "-i",
          "kpss-custom-pg17",
          "psql",
          `postgresql://postgres:pw@host.docker.internal:${DR_SCRATCH_PG_PORT}/kpss_dr_scratch_planner_db`,
          "-v",
          "ON_ERROR_STOP=1",
          "-q",
        ],
        input: "CREATE TABLE t(id int);",
      });
    } finally {
      if (prevContainer === undefined) {
        delete process.env.DR_PG_CONTAINER;
      } else {
        process.env.DR_PG_CONTAINER = prevContainer;
      }
    }

    // 8b. Auto-detect running postgres:17 container (ignoring non-pg17 containers)
    expect(
      selectPostgres17Container(
        "redis-cache\tredis:7-alpine\nkpss-pg16\tpostgres:16-alpine\nkpss-final-core-db\tpostgres:17-alpine\n",
      ),
    ).toBe("kpss-final-core-db");

    const autoRunner = resolvePgToolRunner("pg_dump", {
      platform: "win32",
      spawnFn: ((cmd: string, args: readonly string[] = []) => {
        if (cmd === "pg_dump") {
          return { status: null, error: Object.assign(new Error("ENOENT"), { code: "ENOENT" }) };
        }
        if (cmd === "docker" && args[0] === "ps") {
          return { status: 0, stdout: "kpss-final-spring-db\tpostgres:17-alpine\n", stderr: "" };
        }
        return { status: 1, stdout: "", stderr: "" };
      }) as unknown as typeof spawnSync,
    });
    expect(autoRunner).toEqual({
      mode: "docker-exec",
      binary: "pg_dump",
      container: "kpss-final-spring-db",
    });

    // 8c. Ephemeral docker run fallback when no postgres:17 container is running
    const ephemeralRunner = resolvePgToolRunner("psql", {
      platform: "win32",
      spawnFn: ((cmd: string, args: readonly string[] = []) => {
        if (cmd === "psql") {
          return { status: null, error: Object.assign(new Error("ENOENT"), { code: "ENOENT" }) };
        }
        if (cmd === "docker" && args[0] === "ps") {
          return { status: 0, stdout: "some-redis\tredis:7-alpine\n", stderr: "" };
        }
        if (cmd === "docker" && args[0] === "info") {
          return { status: 0, stdout: "27.5.1\n", stderr: "" };
        }
        return { status: 1, stdout: "", stderr: "" };
      }) as unknown as typeof spawnSync,
    });
    expect(ephemeralRunner).toEqual({
      mode: "docker-run",
      binary: "psql",
      image: DR_DOCKER_POSTGRES_IMAGE,
    });
    expect(
      buildPgToolInvocation(
        ephemeralRunner,
        [`postgresql://postgres:pw@127.0.0.1:${DR_SCRATCH_PG_PORT}/kpss_dr_scratch_core_db`, "-v", "ON_ERROR_STOP=1"],
        "target",
      ),
    ).toEqual({
      command: "docker",
      args: [
        "run",
        "--rm",
        "--add-host=host.docker.internal:host-gateway",
        "-i",
        DR_DOCKER_POSTGRES_IMAGE,
        "psql",
        `postgresql://postgres:pw@host.docker.internal:${DR_SCRATCH_PG_PORT}/kpss_dr_scratch_core_db`,
        "-v",
        "ON_ERROR_STOP=1",
      ],
    });
  });

  it("9. enforces loopback and port-54371 safety guards strictly BEFORE Docker host rewrite", async () => {
    expect(() =>
      rewriteLoopbackUrlForDocker("postgresql://postgres:pw@host.docker.internal:43110/kpss_core_db", "source"),
    ).toThrow(/FINAL_STACK_NON_LOOPBACK/);
    expect(() =>
      rewriteLoopbackUrlForDocker("postgresql://postgres:pw@db.example.com:5432/kpss_core_db", "source"),
    ).toThrow(/FINAL_STACK_NON_LOOPBACK/);
    expect(() =>
      rewriteLoopbackUrlForDocker("postgresql://postgres:pw@127.0.0.1:54371/postgres", "source"),
    ).toThrow(/54371/);
    expect(() =>
      rewriteLoopbackUrlForDocker("postgresql://postgres:pw@db.kqovzwfxnwrjhzqddpoc.supabase.co:5432/postgres", "target"),
    ).toThrow(/known production project reference/i);

    let spawnInvoked = false;
    const guardSpawn = (() => {
      spawnInvoked = true;
      return { status: 0, stdout: "", stderr: "" };
    }) as unknown as typeof spawnSync;

    const driver = createPostgresDrillDriver({
      platform: "win32",
      dockerContainer: "kpss-final-core-db",
      spawnFn: guardSpawn,
      execAdminSql: async () => {
        throw new Error("execAdminSql should not be reached on unsafe target");
      },
    });

    await expect(
      driver.dumpDatabase({
        id: "core-db",
        dbName: "postgres",
        hostPort: 54371,
        sourceUrl: "postgresql://postgres:pw@127.0.0.1:54371/postgres",
      }),
    ).rejects.toThrow(/54371/);

    await expect(
      driver.restoreToScratch(
        {
          id: "core-db",
          dbName: "kpss_core_db",
          hostPort: 43110,
          sourceUrl: "postgresql://postgres:pw@127.0.0.1:43110/kpss_core_db",
        },
        "postgresql://postgres:pw@127.0.0.1:54371/kpss_dr_scratch_core_db",
        "SELECT 1;",
      ),
    ).rejects.toThrow(/54371/);

    expect(spawnInvoked).toBe(false);
  });

  it("10. normalizes PG17 synthetic OID NOT NULL constraint names across restore OID/attnum shifts while preserving constraint counts and named constraints", () => {
    const base = makeSnapshot("planner-db", [{ id: 1, payload: "ok" }]);
    const withConstraints = (constraints: DatabaseSnapshot["tables"][number]["constraints"]): DatabaseSnapshot => ({
      ...base,
      tables: [{ ...base.tables[0]!, constraints }],
    });

    const src = withConstraints([
      { constraintName: "items_pkey", constraintType: "PRIMARY KEY" },
      { constraintName: "2200_16440_1_not_null", constraintType: "CHECK" },
      { constraintName: "2200_16440_3_not_null", constraintType: "CHECK" },
    ]);

    const restoredShift = withConstraints([
      { constraintName: "items_pkey", constraintType: "PRIMARY KEY" },
      { constraintName: "2200_99112_1_not_null", constraintType: "CHECK" },
      { constraintName: "2200_99112_2_not_null", constraintType: "CHECK" },
    ]);
    expect(compareDatabaseSnapshots(src, restoredShift).ok).toBe(true);

    const missingNotNull = withConstraints([
      { constraintName: "items_pkey", constraintType: "PRIMARY KEY" },
      { constraintName: "2200_99112_1_not_null", constraintType: "CHECK" },
    ]);
    expect(compareDatabaseSnapshots(src, missingNotNull).ok).toBe(false);

    const differentNamed = withConstraints([
      { constraintName: "items_pkey_other", constraintType: "PRIMARY KEY" },
      { constraintName: "2200_99112_1_not_null", constraintType: "CHECK" },
      { constraintName: "2200_99112_2_not_null", constraintType: "CHECK" },
    ]);
    expect(compareDatabaseSnapshots(src, differentNamed).ok).toBe(false);
  });
});
