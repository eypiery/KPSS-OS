#!/usr/bin/env node
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { CURRENT_LOGICAL_DATABASES } from "../../src/test/migration/restore/database-inventory";
import { checkSqlDumpSecurity } from "../../src/test/migration/restore/restore-harness";
import {
  KNOWN_PRODUCTION_PROJECT_REFS,
  RestoreSafetyViolationError,
  assertSafeScratchDestination,
  redactConnectionUrl,
} from "../../src/test/migration/restore/safety-guards";
import { REPO_ROOT, assertLoopbackUrl, buildStackTopology } from "./stack-topology.mjs";

/**
 * Dedicated scratch PostgreSQL port for Final Phase DR restore drills.
 * Declared strictly inside the Final Phase port block (43100–43119) and
 * NEVER equal to the mirror live-PG port (54371), default Core (3000), or
 * any docker-compose.services.yml host port.
 */
export const DR_SCRATCH_PG_PORT = 43119;
export const FORBIDDEN_MIRROR_PG_PORT = 54371;
export const DR_PK_CHECKSUM_LIMIT = 1000;

export const DR_TIMING_LABEL = "LOCAL_PROCEDURE_TIME" as const;
export const DR_RPO_RTO_DISCLAIMER = "not provider RPO/RTO (§O37)" as const;

export const O37_POSTURE_REFERENCE = Object.freeze({
  timingLabel: DR_TIMING_LABEL,
  disclaimer: DR_RPO_RTO_DISCLAIMER,
  classes: [
    {
      dataClass: "critical_authoritative",
      targetRpo: "<= 5 min",
      targetRto: "<= 1 h writer/zone | <= 4 h full-region",
      currentPosture: "core-db nightly logical backup (RPO <= 24h, RTO 1-4h manual); PITR PLAN_LIMITED (Free plan)",
    },
    {
      dataClass: "less_critical_authoritative",
      targetRpo: "<= 1 h",
      targetRto: "<= 8 h",
      currentPosture: "service-db-backup.yml workflow present; persistent artifacts pending external secrets",
    },
    {
      dataClass: "derived_projections",
      targetRpo: "N/A (rebuildable)",
      targetRto: "usable degraded serving; full freshness <= 24 h",
      currentPosture: "read-api L4 projections rebuildable from authoritative sources",
    },
    {
      dataClass: "analytics",
      targetRpo: "<= 24 h",
      targetRto: "best-effort",
      currentPosture: "service-db-backup.yml workflow present; replayable from upstream events",
    },
  ],
});

export interface DrTopologyDatabase {
  readonly id: string;
  readonly dbName: string;
  readonly hostPort: number;
  readonly sourceUrl: string;
}

export interface TableColumnSnapshot {
  readonly columnName: string;
  readonly dataType: string;
  readonly isNullable: string;
}

export interface TableConstraintSnapshot {
  readonly constraintName: string;
  readonly constraintType: string;
}

export interface TableSnapshot {
  readonly schema: string;
  readonly tableName: string;
  readonly columns: readonly TableColumnSnapshot[];
  readonly constraints: readonly TableConstraintSnapshot[];
  readonly rowCount: number;
  readonly pkColumns: readonly string[];
  readonly pkChecksumSha256: string;
  readonly samplePkCount: number;
}

export interface DatabaseSnapshot {
  readonly databaseId: string;
  readonly tables: readonly TableSnapshot[];
}

export type ParityMismatchCategory =
  | "MISSING_TABLE"
  | "EXTRA_TABLE"
  | "COLUMN_MISMATCH"
  | "CONSTRAINT_MISMATCH"
  | "ROW_COUNT_MISMATCH"
  | "PK_CHECKSUM_MISMATCH";

export interface ParityMismatch {
  readonly category: ParityMismatchCategory;
  readonly table: string;
  readonly detail: string;
}

export interface ParityResult {
  readonly ok: boolean;
  readonly tableCountSource: number;
  readonly tableCountScratch: number;
  readonly mismatches: readonly ParityMismatch[];
}

export interface DrDatabaseResult {
  readonly databaseId: string;
  readonly dbName: string;
  readonly status: "PASS" | "FAIL" | "REJECTED_SAFETY_VIOLATION";
  readonly sourceRedacted: string;
  readonly targetRedacted: string;
  readonly timingLabel: typeof DR_TIMING_LABEL;
  readonly rpoRtoDisclaimer: typeof DR_RPO_RTO_DISCLAIMER;
  readonly dumpDurationMs: number;
  readonly restoreDurationMs: number;
  readonly verifyDurationMs: number;
  readonly totalDurationMs: number;
  readonly securityChecks: {
    readonly noAuthSessionTablesFound: boolean;
    readonly noStorageSessionTablesFound: boolean;
    readonly credentialsRedacted: boolean;
  };
  readonly parity: ParityResult;
  readonly error?: string;
}

export interface DrDrillReport {
  readonly reportVersion: "1.0.0";
  readonly status: "PASS" | "FAIL";
  readonly timingLabel: typeof DR_TIMING_LABEL;
  readonly rpoRtoDisclaimer: typeof DR_RPO_RTO_DISCLAIMER;
  readonly scratchPort: number;
  readonly executedAt: string;
  readonly o37PostureReference: typeof O37_POSTURE_REFERENCE;
  readonly totalDatabases: number;
  readonly passedDatabases: number;
  readonly failedDatabases: number;
  readonly totalDurationMs: number;
  readonly results: readonly DrDatabaseResult[];
}

export interface DrillDriver {
  dumpDatabase(db: DrTopologyDatabase): Promise<string>;
  restoreToScratch(db: DrTopologyDatabase, targetUrl: string, sqlDump: string): Promise<void>;
  inspectDatabase(dbId: string, connectionUrl: string): Promise<DatabaseSnapshot>;
}

export interface RunDrDrillOptions {
  readonly databases?: readonly DrTopologyDatabase[];
  readonly scratchTargetBaseUrl?: string;
  readonly scratchPort?: number;
  readonly confirmScratchOptIn?: boolean;
  readonly filterDatabaseIds?: readonly string[];
  readonly driver?: DrillDriver;
  readonly dryRun?: boolean;
}

function normalizeUrlIdentity(rawUrl: string): { host: string; port: number; database: string } {
  const parsed = new URL(rawUrl.trim());
  const host = parsed.hostname.toLowerCase();
  const effectivePort = parsed.port ? Number.parseInt(parsed.port, 10) : 5432;
  const database = parsed.pathname.replace(/^\/+/, "");
  return { host, port: effectivePort, database };
}

/**
 * Validates that a Postgres URL is loopback-only, never targets production project refs,
 * and NEVER uses the mirror live-PG port 54371.
 */
export function assertSafeDrUrl(rawUrl: string | undefined, role: "source" | "target"): string {
  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
    throw new RestoreSafetyViolationError(`DR ${role} URL is empty or missing.`);
  }
  const trimmed = rawUrl.trim();
  const lower = trimmed.toLowerCase();
  for (const prodRef of KNOWN_PRODUCTION_PROJECT_REFS) {
    if (lower.includes(prodRef)) {
      throw new RestoreSafetyViolationError(
        `DR ${role} URL contains known production project reference '${prodRef}'.`,
      );
    }
  }

  let validated: string;
  try {
    validated = assertLoopbackUrl(trimmed, `dr-${role}`);
  } catch (err) {
    throw new RestoreSafetyViolationError(err instanceof Error ? err.message : String(err));
  }

  const identity = normalizeUrlIdentity(validated);
  if (identity.port === FORBIDDEN_MIRROR_PG_PORT) {
    throw new RestoreSafetyViolationError(
      `DR ${role} URL refuses mirror live-PG port ${FORBIDDEN_MIRROR_PG_PORT}.`,
    );
  }
  return validated;
}

/**
 * Validates both source and target URLs for a restore drill, enforcing:
 * - explicit scratch opt-in (`confirmScratchOptIn` or `KPSS_SCRATCH_RESTORE_CONFIRM=true`)
 * - loopback-only source & target, never port 54371, never production ref
 * - `target !== source` (both string and normalized host/port/db identity)
 */
export function assertSafeDrillPair(
  sourceUrl: string | undefined,
  targetUrl: string | undefined,
  confirmScratchOptIn: boolean,
): { sourceUrl: string; targetUrl: string } {
  const optIn = confirmScratchOptIn || process.env.KPSS_SCRATCH_RESTORE_CONFIRM === "true";
  if (!optIn) {
    throw new RestoreSafetyViolationError(
      "Explicit scratch restore confirmation missing (set confirmScratchOptIn: true or KPSS_SCRATCH_RESTORE_CONFIRM=true).",
    );
  }

  const safeSource = assertSafeDrUrl(sourceUrl, "source");
  const safeTarget = assertSafeDrUrl(targetUrl, "target");

  assertSafeScratchDestination(safeTarget, safeSource);

  const srcId = normalizeUrlIdentity(safeSource);
  const tgtId = normalizeUrlIdentity(safeTarget);
  if (srcId.host === tgtId.host && srcId.port === tgtId.port && srcId.database === tgtId.database) {
    throw new RestoreSafetyViolationError(
      `Source and Target resolve to the identical Postgres instance/database (${redactConnectionUrl(safeSource)}).`,
    );
  }

  return { sourceUrl: safeSource, targetUrl: safeTarget };
}

/**
 * Resolves the complete set of databases to drill from `stack-topology.mjs`
 * (covering `database-inventory.ts` union compose `*-db` union override DBs).
 */
export function resolveDrTopologyDatabases(options?: {
  stackEnvJsonPath?: string;
  envOverrides?: Record<string, string | undefined>;
}): DrTopologyDatabase[] {
  let rawDatabases: Array<{ id: string; dbName: string; hostPort: number; url: string }>;

  if (options?.stackEnvJsonPath) {
    const parsed = JSON.parse(fs.readFileSync(options.stackEnvJsonPath, "utf8")) as {
      databases: Array<{ id: string; dbName: string; hostPort: number; url: string }>;
    };
    rawDatabases = parsed.databases;
  } else {
    const topology = buildStackTopology(options?.envOverrides ?? {});
    rawDatabases = topology.databases;
  }

  const byId = new Map<string, DrTopologyDatabase>();
  for (const entry of rawDatabases) {
    byId.set(entry.id, {
      id: entry.id,
      dbName: entry.dbName,
      hostPort: entry.hostPort,
      sourceUrl: entry.url,
    });
  }

  for (const inv of CURRENT_LOGICAL_DATABASES) {
    if (!byId.has(inv.id)) {
      throw new Error(
        `DR_TOPOLOGY_MISSING_DB: stack-topology.mjs is missing inventory DB '${inv.id}'`,
      );
    }
  }

  return Array.from(byId.values());
}

/**
 * Builds an isolated per-database scratch connection URL on the scratch PG17 port.
 */
export function buildScratchTargetUrl(
  db: DrTopologyDatabase,
  scratchBaseUrl?: string,
  scratchPort: number = DR_SCRATCH_PG_PORT,
): string {
  const sanitizedSuffix = db.id.replace(/[^a-z0-9_]/gi, "_").toLowerCase();
  const scratchDbName = `kpss_dr_scratch_${sanitizedSuffix}`;
  if (scratchBaseUrl) {
    const parsed = new URL(scratchBaseUrl);
    parsed.pathname = `/${scratchDbName}`;
    return parsed.toString();
  }
  return `postgresql://postgres:kpss_dr_scratch_pw@127.0.0.1:${scratchPort}/${scratchDbName}`;
}

function stableCanonicalValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(stableCanonicalValue);
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    const out: Record<string, unknown> = {};
    for (const [k, v] of entries) {
      out[k] = stableCanonicalValue(v);
    }
    return out;
  }
  return value;
}

/**
 * Computes a deterministic SHA-256 checksum over the ordered sample of up to
 * 1,000 smallest-PK rows for a table.
 */
export function computePkChecksumSha256(
  rows: readonly Record<string, unknown>[],
  pkColumns: readonly string[],
): string {
  const limited = rows.slice(0, DR_PK_CHECKSUM_LIMIT);
  const canonicalPayload = {
    pkColumns: [...pkColumns],
    rows: limited.map((row) => stableCanonicalValue(row)),
  };
  return createHash("sha256").update(JSON.stringify(canonicalPayload), "utf8").digest("hex");
}

function tableKey(t: { schema: string; tableName: string }): string {
  return `${t.schema}.${t.tableName}`;
}

function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

function normalizeConstraintName(name: string): string {
  // Synthetic PG17 NOT NULL names encode `<schema_oid>_<table_oid>_<attnum>_not_null`;
  // both table OIDs and dropped-column attnum gaps differ after pg_dump/psql restore,
  // while per-column nullability is verified directly in the column snapshot comparison.
  return name.replace(/^\d+_\d+_\d+_not_null$/, "pg_not_null");
}

/**
 * Compares schema (tables, columns, constraints), per-table row counts, and
 * 1,000-smallest-PK checksums between source and restored scratch snapshots.
 */
export function compareDatabaseSnapshots(
  source: DatabaseSnapshot,
  scratch: DatabaseSnapshot,
): ParityResult {
  const mismatches: ParityMismatch[] = [];
  const srcByKey = new Map(source.tables.map((t) => [tableKey(t), t]));
  const scratchByKey = new Map(scratch.tables.map((t) => [tableKey(t), t]));

  const allKeys = Array.from(new Set([...srcByKey.keys(), ...scratchByKey.keys()])).sort();

  for (const key of allKeys) {
    const src = srcByKey.get(key);
    const dst = scratchByKey.get(key);

    if (!src && dst) {
      mismatches.push({
        category: "EXTRA_TABLE",
        table: key,
        detail: `Table '${key}' exists in scratch but not in source.`,
      });
      continue;
    }
    if (src && !dst) {
      mismatches.push({
        category: "MISSING_TABLE",
        table: key,
        detail: `Table '${key}' exists in source but was not restored in scratch.`,
      });
      continue;
    }
    if (!src || !dst) continue;

    // 1. Columns comparison
    const srcCols = [...src.columns].sort((a, b) => a.columnName.localeCompare(b.columnName));
    const dstCols = [...dst.columns].sort((a, b) => a.columnName.localeCompare(b.columnName));
    if (JSON.stringify(srcCols) !== JSON.stringify(dstCols)) {
      mismatches.push({
        category: "COLUMN_MISMATCH",
        table: key,
        detail: `Column schema mismatch on '${key}' (source=${srcCols.length} cols, scratch=${dstCols.length} cols).`,
      });
    }

    // 2. Constraints comparison
    const srcCons = src.constraints
      .map((c) => ({
        constraintName: normalizeConstraintName(c.constraintName),
        constraintType: c.constraintType,
      }))
      .sort((a, b) =>
        `${a.constraintType}:${a.constraintName}`.localeCompare(`${b.constraintType}:${b.constraintName}`),
      );
    const dstCons = dst.constraints
      .map((c) => ({
        constraintName: normalizeConstraintName(c.constraintName),
        constraintType: c.constraintType,
      }))
      .sort((a, b) =>
        `${a.constraintType}:${a.constraintName}`.localeCompare(`${b.constraintType}:${b.constraintName}`),
      );
    if (JSON.stringify(srcCons) !== JSON.stringify(dstCons)) {
      mismatches.push({
        category: "CONSTRAINT_MISMATCH",
        table: key,
        detail: `Constraint mismatch on '${key}' (source=${srcCons.length}, scratch=${dstCons.length}).`,
      });
    }

    // 3. Row count comparison
    if (src.rowCount !== dst.rowCount) {
      mismatches.push({
        category: "ROW_COUNT_MISMATCH",
        table: key,
        detail: `Row count mismatch on '${key}': source=${src.rowCount}, scratch=${dst.rowCount}.`,
      });
    }

    // 4. 1000-smallest-PK checksum comparison
    if (src.pkChecksumSha256 !== dst.pkChecksumSha256) {
      mismatches.push({
        category: "PK_CHECKSUM_MISMATCH",
        table: key,
        detail: `PK checksum mismatch on '${key}': source=${src.pkChecksumSha256} != scratch=${dst.pkChecksumSha256}.`,
      });
    }
  }

  return {
    ok: mismatches.length === 0,
    tableCountSource: source.tables.length,
    tableCountScratch: scratch.tables.length,
    mismatches,
  };
}

export const DR_DOCKER_POSTGRES_IMAGE = "postgres:17-alpine";
const DOCKER_REWRITE_LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export type PgToolRunner =
  | { readonly mode: "host"; readonly binary: string }
  | { readonly mode: "docker-exec"; readonly binary: string; readonly container: string }
  | { readonly mode: "docker-run"; readonly binary: string; readonly image: string };

export interface CreatePostgresDrillDriverOptions {
  readonly pgDumpBin?: string;
  readonly psqlBin?: string;
  readonly dockerContainer?: string;
  readonly dockerImage?: string;
  readonly platform?: NodeJS.Platform;
  readonly spawnFn?: typeof spawnSync;
  readonly execAdminSql?: (adminUrl: string, scratchDbName: string) => Promise<void>;
}

/**
 * Validates a Postgres URL with `assertSafeDrUrl` BEFORE rewriting loopback
 * hosts (`127.0.0.1`, `localhost`, `::1`) to `host.docker.internal` for Docker execution.
 */
export function rewriteLoopbackUrlForDocker(
  rawUrl: string,
  role: "source" | "target",
): string {
  const validated = assertSafeDrUrl(rawUrl, role);
  const parsed = new URL(validated);
  if (DOCKER_REWRITE_LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    parsed.hostname = "host.docker.internal";
  }
  return parsed.toString();
}

export function selectPostgres17Container(psOutput: string): string | null {
  const lines = psOutput
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const candidates: Array<{ name: string; image: string }> = [];
  for (const line of lines) {
    const [name, image] = line.split("\t");
    if (!name || !image) continue;
    if (/^(?:[^/]+\/)*(?:library\/)?postgres:17(?:$|[.-])/i.test(image.trim())) {
      candidates.push({ name: name.trim(), image: image.trim() });
    }
  }
  if (candidates.length === 0) return null;
  const preferred =
    candidates.find((c) => /dr[-_]?scratch/i.test(c.name)) ??
    candidates.find((c) => /^kpss[-_]?final/i.test(c.name)) ??
    candidates.find((c) => /^kpss/i.test(c.name)) ??
    candidates[0];
  return preferred.name;
}

function isHostBinaryAvailable(binary: string, spawnFn: typeof spawnSync): boolean {
  const res = spawnFn(binary, ["--version"], {
    encoding: "utf8",
    timeout: 5000,
  });
  return !res.error && res.status === 0;
}

function detectRunningPostgres17Container(spawnFn: typeof spawnSync): string | null {
  const res = spawnFn(
    "docker",
    ["ps", "--filter", "status=running", "--format", "{{.Names}}\t{{.Image}}"],
    {
      encoding: "utf8",
      timeout: 5000,
    },
  );
  if (res.error || res.status !== 0) return null;
  return selectPostgres17Container(typeof res.stdout === "string" ? res.stdout : "");
}

function isDockerDaemonAvailable(spawnFn: typeof spawnSync): boolean {
  const res = spawnFn("docker", ["info", "--format", "{{.ServerVersion}}"], {
    encoding: "utf8",
    timeout: 5000,
  });
  return !res.error && res.status === 0;
}

/**
 * Resolves how `pg_dump` or `psql` should be executed:
 * 1. Explicit binary override (`explicitBin`) -> run directly unchanged.
 * 2. Host binary present on PATH -> run directly unchanged.
 * 3. On Windows (or when `DR_PG_CONTAINER` / `dockerContainer` is set):
 *    - `DR_PG_CONTAINER` / `dockerContainer` -> `docker exec -i <container>`
 *    - Auto-detected running `postgres:17` container -> `docker exec -i <container>`
 *    - Ephemeral `docker run --rm --add-host=host.docker.internal:host-gateway -i postgres:17-alpine`
 */
export function resolvePgToolRunner(
  binary: "pg_dump" | "psql",
  options?: {
    explicitBin?: string;
    dockerContainer?: string;
    dockerImage?: string;
    platform?: NodeJS.Platform;
    spawnFn?: typeof spawnSync;
  },
): PgToolRunner {
  if (options?.explicitBin && options.explicitBin.trim().length > 0) {
    return { mode: "host", binary: options.explicitBin };
  }

  const spawnFn = options?.spawnFn ?? spawnSync;
  if (isHostBinaryAvailable(binary, spawnFn)) {
    return { mode: "host", binary };
  }

  const explicitContainer = (options?.dockerContainer ?? process.env.DR_PG_CONTAINER)?.trim();
  const platform = options?.platform ?? process.platform;
  if (platform === "win32" || Boolean(explicitContainer)) {
    if (explicitContainer) {
      return { mode: "docker-exec", binary, container: explicitContainer };
    }
    const detected = detectRunningPostgres17Container(spawnFn);
    if (detected) {
      return { mode: "docker-exec", binary, container: detected };
    }
    if (isDockerDaemonAvailable(spawnFn)) {
      return {
        mode: "docker-run",
        binary,
        image: options?.dockerImage ?? DR_DOCKER_POSTGRES_IMAGE,
      };
    }
  }

  return { mode: "host", binary };
}

export function buildPgToolInvocation(
  runner: PgToolRunner,
  args: readonly string[],
  role: "source" | "target",
): { command: string; args: string[] } {
  // Enforce URL safety guards on every URL argument BEFORE any host rewrite.
  const validatedArgs = args.map((arg) =>
    /^postgres(?:ql)?:\/\//i.test(arg.trim()) ? assertSafeDrUrl(arg, role) : arg,
  );

  if (runner.mode === "host") {
    return { command: runner.binary, args: validatedArgs };
  }

  const dockerArgs = validatedArgs.map((arg) =>
    /^postgres(?:ql)?:\/\//i.test(arg.trim()) ? rewriteLoopbackUrlForDocker(arg, role) : arg,
  );

  if (runner.mode === "docker-exec") {
    return {
      command: "docker",
      args: ["exec", "-i", runner.container, runner.binary, ...dockerArgs],
    };
  }

  return {
    command: "docker",
    args: [
      "run",
      "--rm",
      "--add-host=host.docker.internal:host-gateway",
      "-i",
      runner.image,
      runner.binary,
      ...dockerArgs,
    ],
  };
}

function runPgBinary(
  binary: string,
  args: string[],
  input?: string,
  spawnFn: typeof spawnSync = spawnSync,
): { stdout: string; stderr: string } {
  const res = spawnFn(binary, args, {
    encoding: "utf8",
    input,
    maxBuffer: 128 * 1024 * 1024,
  });
  if (res.error) {
    throw res.error;
  }
  const stdout = typeof res.stdout === "string" ? res.stdout : "";
  const stderr = typeof res.stderr === "string" ? res.stderr : "";
  if (res.status !== 0) {
    throw new Error(redactConnectionUrl(`${binary} failed (exit ${res.status}): ${stderr.trim()}`));
  }
  return { stdout, stderr };
}

/**
 * Inspects a live Postgres database to build a deterministic `DatabaseSnapshot`
 * covering tables, columns, constraints, row counts, and 1,000-smallest-PK checksums.
 */
export async function inspectPostgresDatabase(
  dbId: string,
  connectionUrl: string,
): Promise<DatabaseSnapshot> {
  assertSafeDrUrl(connectionUrl, "target");
  const sql = postgres(connectionUrl, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const excludedSchemas =
      dbId === "core-db"
        ? ["pg_catalog", "information_schema", "auth", "storage"]
        : ["pg_catalog", "information_schema"];

    const tableRows = await sql<{ table_schema: string; table_name: string }[]>`
      SELECT table_schema, table_name
      FROM information_schema.tables
      WHERE table_type = 'BASE TABLE'
        AND table_schema <> ALL(${excludedSchemas})
        AND table_name <> '__final_core_migrations'
      ORDER BY table_schema ASC, table_name ASC
    `;

    const columnRows = await sql<{
      table_schema: string;
      table_name: string;
      column_name: string;
      data_type: string;
      is_nullable: string;
    }[]>`
      SELECT table_schema, table_name, column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema <> ALL(${excludedSchemas})
      ORDER BY table_schema ASC, table_name ASC, ordinal_position ASC
    `;

    const constraintRows = await sql<{
      table_schema: string;
      table_name: string;
      constraint_name: string;
      constraint_type: string;
    }[]>`
      SELECT table_schema, table_name, constraint_name, constraint_type
      FROM information_schema.table_constraints
      WHERE table_schema <> ALL(${excludedSchemas})
      ORDER BY table_schema ASC, table_name ASC, constraint_name ASC
    `;

    const pkRows = await sql<{
      table_schema: string;
      table_name: string;
      column_name: string;
      ordinal_position: number;
    }[]>`
      SELECT tc.table_schema, tc.table_name, kcu.column_name, kcu.ordinal_position
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
       AND tc.table_schema = kcu.table_schema
       AND tc.table_name = kcu.table_name
      WHERE tc.constraint_type = 'PRIMARY KEY'
        AND tc.table_schema <> ALL(${excludedSchemas})
      ORDER BY tc.table_schema ASC, tc.table_name ASC, kcu.ordinal_position ASC
    `;

    const tables: TableSnapshot[] = [];
    for (const t of tableRows) {
      const schema = t.table_schema;
      const tableName = t.table_name;
      const qualified = `${quoteIdent(schema)}.${quoteIdent(tableName)}`;

      const columns = columnRows
        .filter((c) => c.table_schema === schema && c.table_name === tableName)
        .map((c) => ({
          columnName: c.column_name,
          dataType: c.data_type,
          isNullable: c.is_nullable,
        }));

      const constraints = constraintRows
        .filter((c) => c.table_schema === schema && c.table_name === tableName)
        .map((c) => ({
          constraintName: c.constraint_name,
          constraintType: c.constraint_type,
        }));

      const pkColumns = pkRows
        .filter((p) => p.table_schema === schema && p.table_name === tableName)
        .map((p) => p.column_name);

      const countRes = await sql.unsafe<{ cnt: number }[]>(
        `SELECT COUNT(*)::int AS cnt FROM ${qualified}`,
      );
      const rowCount = Number(countRes[0]?.cnt ?? 0);

      const orderClause =
        pkColumns.length > 0
          ? pkColumns.map((col) => `${quoteIdent(col)} ASC`).join(", ")
          : columns.map((col) => `${quoteIdent(col.columnName)} ASC`).join(", ");

      const sampleRows =
        orderClause.length > 0
          ? await sql.unsafe<Record<string, unknown>[]>(
              `SELECT * FROM ${qualified} ORDER BY ${orderClause} LIMIT ${DR_PK_CHECKSUM_LIMIT}`,
            )
          : [];

      tables.push({
        schema,
        tableName,
        columns,
        constraints,
        rowCount,
        pkColumns,
        pkChecksumSha256: computePkChecksumSha256(sampleRows, pkColumns),
        samplePkCount: sampleRows.length,
      });
    }

    return { databaseId: dbId, tables };
  } finally {
    await sql.end({ timeout: 3 });
  }
}

export function createPostgresDrillDriver(
  options?: CreatePostgresDrillDriverOptions,
): DrillDriver {
  const spawnFn = options?.spawnFn ?? spawnSync;
  let pgDumpRunner: PgToolRunner | null = null;
  let psqlRunner: PgToolRunner | null = null;

  const getPgDumpRunner = (): PgToolRunner => {
    if (!pgDumpRunner) {
      pgDumpRunner = resolvePgToolRunner("pg_dump", {
        explicitBin: options?.pgDumpBin,
        dockerContainer: options?.dockerContainer,
        dockerImage: options?.dockerImage,
        platform: options?.platform,
        spawnFn,
      });
    }
    return pgDumpRunner;
  };

  const getPsqlRunner = (): PgToolRunner => {
    if (!psqlRunner) {
      psqlRunner = resolvePgToolRunner("psql", {
        explicitBin: options?.psqlBin,
        dockerContainer: options?.dockerContainer,
        dockerImage: options?.dockerImage,
        platform: options?.platform,
        spawnFn,
      });
    }
    return psqlRunner;
  };

  return {
    async dumpDatabase(db) {
      assertSafeDrUrl(db.sourceUrl, "source");
      const args = ["--no-owner", "--no-privileges", "--format=plain"];
      if (db.id === "core-db") {
        // Red Team C-01: never dump auth.* or storage.* session material
        args.push("--schema=public");
      }
      args.push(db.sourceUrl);
      const invocation = buildPgToolInvocation(getPgDumpRunner(), args, "source");
      const { stdout } = runPgBinary(invocation.command, invocation.args, undefined, spawnFn);
      return stdout;
    },

    async restoreToScratch(db, targetUrl, sqlDump) {
      assertSafeDrUrl(targetUrl, "target");
      const targetParsed = new URL(targetUrl);
      const scratchDbName = targetParsed.pathname.replace(/^\/+/, "");
      const adminUrl = new URL(targetUrl);
      adminUrl.pathname = "/postgres";

      assertSafeDrUrl(adminUrl.toString(), "target");
      if (options?.execAdminSql) {
        await options.execAdminSql(adminUrl.toString(), scratchDbName);
      } else {
        const adminSql = postgres(adminUrl.toString(), { max: 1, prepare: false, onnotice: () => {} });
        try {
          await adminSql.unsafe(`DROP DATABASE IF EXISTS ${quoteIdent(scratchDbName)}`);
          await adminSql.unsafe(`CREATE DATABASE ${quoteIdent(scratchDbName)}`);
        } finally {
          await adminSql.end({ timeout: 3 });
        }

        if (db.id === "core-db") {
          assertSafeDrUrl(db.sourceUrl, "source");
          const shimSql = fs.readFileSync(path.join(REPO_ROOT, "scripts", "final", "core-db-shim.sql"), "utf8");
          const targetSql = postgres(targetUrl, { max: 1, prepare: false, onnotice: () => {} });
          const srcSql = postgres(db.sourceUrl, { max: 1, prepare: false, onnotice: () => {} });
          try {
            await targetSql.unsafe(shimSql);
            const fkUsers = await srcSql<{ id: string }[]>`
              SELECT DISTINCT user_id::text AS id FROM public.profiles
              UNION
              SELECT DISTINCT user_id::text AS id FROM public.workbook_cards
            `;
            for (const row of fkUsers) {
              await targetSql`
                INSERT INTO auth.users (id)
                VALUES (${row.id}::uuid)
                ON CONFLICT (id) DO NOTHING
              `;
            }
          } finally {
            await Promise.all([targetSql.end({ timeout: 3 }), srcSql.end({ timeout: 3 })]);
          }
        }
      }

      const invocation = buildPgToolInvocation(
        getPsqlRunner(),
        [targetUrl, "-v", "ON_ERROR_STOP=1", "-q"],
        "target",
      );
      const effectiveDump =
        db.id === "core-db"
          ? sqlDump.replace(/^CREATE SCHEMA public;$/m, "CREATE SCHEMA IF NOT EXISTS public;")
          : sqlDump;
      runPgBinary(invocation.command, invocation.args, effectiveDump, spawnFn);
    },

    async inspectDatabase(dbId, connectionUrl) {
      return inspectPostgresDatabase(dbId, connectionUrl);
    },
  };
}

/**
 * Executes the Final Phase restore drill across all topology databases.
 */
export async function runDrDrill(options: RunDrDrillOptions = {}): Promise<DrDrillReport> {
  const startedAt = Date.now();
  const scratchPort = options.scratchPort ?? DR_SCRATCH_PG_PORT;
  if (scratchPort === FORBIDDEN_MIRROR_PG_PORT) {
    throw new RestoreSafetyViolationError(
      `Scratch PG port ${FORBIDDEN_MIRROR_PG_PORT} is strictly forbidden.`,
    );
  }

  let databases = options.databases ? [...options.databases] : resolveDrTopologyDatabases();
  if (options.filterDatabaseIds && options.filterDatabaseIds.length > 0) {
    const allowed = new Set(options.filterDatabaseIds);
    databases = databases.filter((d) => allowed.has(d.id));
  }

  const confirmOptIn = options.confirmScratchOptIn ?? false;
  const driver = options.driver ?? createPostgresDrillDriver();
  const results: DrDatabaseResult[] = [];

  for (const db of databases) {
    const dbStart = Date.now();
    const targetUrl = buildScratchTargetUrl(db, options.scratchTargetBaseUrl, scratchPort);
    const sourceRedacted = redactConnectionUrl(db.sourceUrl);
    const targetRedacted = redactConnectionUrl(targetUrl);

    try {
      assertSafeDrillPair(db.sourceUrl, targetUrl, confirmOptIn);
    } catch (err) {
      results.push({
        databaseId: db.id,
        dbName: db.dbName,
        status: "REJECTED_SAFETY_VIOLATION",
        sourceRedacted,
        targetRedacted,
        timingLabel: DR_TIMING_LABEL,
        rpoRtoDisclaimer: DR_RPO_RTO_DISCLAIMER,
        dumpDurationMs: 0,
        restoreDurationMs: 0,
        verifyDurationMs: 0,
        totalDurationMs: Date.now() - dbStart,
        securityChecks: {
          noAuthSessionTablesFound: true,
          noStorageSessionTablesFound: true,
          credentialsRedacted: true,
        },
        parity: { ok: false, tableCountSource: 0, tableCountScratch: 0, mismatches: [] },
        error: err instanceof Error ? err.message : String(err),
      });
      continue;
    }

    if (options.dryRun) {
      results.push({
        databaseId: db.id,
        dbName: db.dbName,
        status: "PASS",
        sourceRedacted,
        targetRedacted,
        timingLabel: DR_TIMING_LABEL,
        rpoRtoDisclaimer: DR_RPO_RTO_DISCLAIMER,
        dumpDurationMs: 0,
        restoreDurationMs: 0,
        verifyDurationMs: 0,
        totalDurationMs: Date.now() - dbStart,
        securityChecks: {
          noAuthSessionTablesFound: true,
          noStorageSessionTablesFound: true,
          credentialsRedacted: true,
        },
        parity: { ok: true, tableCountSource: 0, tableCountScratch: 0, mismatches: [] },
      });
      continue;
    }

    let dumpDurationMs = 0;
    let restoreDurationMs = 0;
    let verifyDurationMs = 0;

    try {
      const dumpStart = Date.now();
      const dumpSql = await driver.dumpDatabase(db);
      dumpDurationMs = Date.now() - dumpStart;

      const secChecks = checkSqlDumpSecurity(dumpSql);
      if (!secChecks.noAuthSessionTablesFound || !secChecks.noStorageSessionTablesFound) {
        results.push({
          databaseId: db.id,
          dbName: db.dbName,
          status: "FAIL",
          sourceRedacted,
          targetRedacted,
          timingLabel: DR_TIMING_LABEL,
          rpoRtoDisclaimer: DR_RPO_RTO_DISCLAIMER,
          dumpDurationMs,
          restoreDurationMs: 0,
          verifyDurationMs: 0,
          totalDurationMs: Date.now() - dbStart,
          securityChecks: { ...secChecks, credentialsRedacted: true },
          parity: { ok: false, tableCountSource: 0, tableCountScratch: 0, mismatches: [] },
          error: "Dump contains forbidden auth/storage session material (violates C-01).",
        });
        continue;
      }

      const restoreStart = Date.now();
      await driver.restoreToScratch(db, targetUrl, dumpSql);
      restoreDurationMs = Date.now() - restoreStart;

      const verifyStart = Date.now();
      const [srcSnap, dstSnap] = await Promise.all([
        driver.inspectDatabase(db.id, db.sourceUrl),
        driver.inspectDatabase(db.id, targetUrl),
      ]);
      const parity = compareDatabaseSnapshots(srcSnap, dstSnap);
      verifyDurationMs = Date.now() - verifyStart;

      results.push({
        databaseId: db.id,
        dbName: db.dbName,
        status: parity.ok ? "PASS" : "FAIL",
        sourceRedacted,
        targetRedacted,
        timingLabel: DR_TIMING_LABEL,
        rpoRtoDisclaimer: DR_RPO_RTO_DISCLAIMER,
        dumpDurationMs,
        restoreDurationMs,
        verifyDurationMs,
        totalDurationMs: Date.now() - dbStart,
        securityChecks: { ...secChecks, credentialsRedacted: true },
        parity,
        error: parity.ok
          ? undefined
          : `Parity failed with ${parity.mismatches.length} mismatch(es): ${parity.mismatches.map((m) => m.detail).join("; ")}`,
      });
    } catch (err) {
      results.push({
        databaseId: db.id,
        dbName: db.dbName,
        status: "FAIL",
        sourceRedacted,
        targetRedacted,
        timingLabel: DR_TIMING_LABEL,
        rpoRtoDisclaimer: DR_RPO_RTO_DISCLAIMER,
        dumpDurationMs,
        restoreDurationMs,
        verifyDurationMs,
        totalDurationMs: Date.now() - dbStart,
        securityChecks: {
          noAuthSessionTablesFound: true,
          noStorageSessionTablesFound: true,
          credentialsRedacted: true,
        },
        parity: { ok: false, tableCountSource: 0, tableCountScratch: 0, mismatches: [] },
        error: redactConnectionUrl(err instanceof Error ? err.message : String(err)),
      });
    }
  }

  const passedDatabases = results.filter((r) => r.status === "PASS").length;
  const failedDatabases = results.length - passedDatabases;

  return {
    reportVersion: "1.0.0",
    status: failedDatabases === 0 && results.length > 0 ? "PASS" : "FAIL",
    timingLabel: DR_TIMING_LABEL,
    rpoRtoDisclaimer: DR_RPO_RTO_DISCLAIMER,
    scratchPort,
    executedAt: new Date().toISOString(),
    o37PostureReference: O37_POSTURE_REFERENCE,
    totalDatabases: results.length,
    passedDatabases,
    failedDatabases,
    totalDurationMs: Date.now() - startedAt,
    results,
  };
}

function parseArgValue(argv: readonly string[], flag: string): string | undefined {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === flag && i + 1 < argv.length) return argv[i + 1];
    if (argv[i].startsWith(`${flag}=`)) return argv[i].slice(flag.length + 1);
  }
  return undefined;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes("--dry-run");
  const jsonOut = argv.includes("--json");
  const confirmScratchOptIn = argv.includes("--confirm-scratch");
  const scratchPortRaw = parseArgValue(argv, "--scratch-port");
  const scratchPort = scratchPortRaw ? Number.parseInt(scratchPortRaw, 10) : DR_SCRATCH_PG_PORT;
  const scratchTargetBaseUrl = parseArgValue(argv, "--scratch-url") ?? process.env.KPSS_DR_SCRATCH_PG_URL;
  const stackEnvJsonPath = parseArgValue(argv, "--stack-env-json");
  const dbFilter = parseArgValue(argv, "--db");
  const outPath =
    parseArgValue(argv, "--out") ??
    process.env.KPSS_DR_OUT ??
    path.join(REPO_ROOT, "test-results", "final", "dr-drill.json");

  const databases = resolveDrTopologyDatabases({ stackEnvJsonPath });
  const report = await runDrDrill({
    databases,
    scratchTargetBaseUrl,
    scratchPort,
    confirmScratchOptIn: confirmScratchOptIn || dryRun,
    filterDatabaseIds: dbFilter ? dbFilter.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
    dryRun,
  });

  if (!dryRun) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  }

  if (jsonOut) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(
      `[final:dr] status=${report.status} total=${report.totalDatabases} passed=${report.passedDatabases} failed=${report.failedDatabases} timing=${report.timingLabel} (${report.rpoRtoDisclaimer})\n`,
    );
    for (const r of report.results) {
      process.stdout.write(
        `  - ${r.databaseId}: ${r.status} (total=${r.totalDurationMs}ms, tables=${r.parity.tableCountScratch})${r.error ? ` — ${r.error}` : ""}\n`,
      );
    }
  }

  if (report.status !== "PASS") {
    process.exit(1);
  }
}

const isEntrypoint =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err) => {
    process.stderr.write(`[final:dr] FATAL: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
