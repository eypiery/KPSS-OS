/**
 * W13-DK (`WAVE13_EXECUTION_BRIEF.md` §2 D-W13-5, §4 W13-DK) — Identity-map archive exporter.
 *
 * Connects ONLY to local `w13_scratch_*` databases inside `BEGIN TRANSACTION READ ONLY`.
 * Emits sorted NDJSON + manifest `{ table, rowCount, sha256, exportedAt }`.
 * Missing map exits 4 (`MAP_ABSENT`). Never calls raw unsafe SQL.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { TransactionSql } from "postgres";
import { parseTableTarget } from "./drop-plan";
import {
  resolveScratchUrlFromArgsAndEnv,
  runWithReadOnlyScratch,
  ScratchGuardError,
} from "./scratch-guard";

export class MapAbsentError extends Error {
  readonly exitCode = 4 as const;
  readonly code = "MAP_ABSENT" as const;

  constructor(readonly table: string) {
    super(`MAP_ABSENT: identity map table '${table}' does not exist.`);
    this.name = "MapAbsentError";
  }
}

export interface IdentityMapManifest {
  readonly table: string;
  readonly rowCount: number;
  readonly sha256: string;
  readonly exportedAt: string;
}

export interface IdentityMapArchiveResult {
  readonly ndjson: string;
  readonly lines: readonly string[];
  readonly manifest: IdentityMapManifest;
}

function canonicalizeValue(value: unknown): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = canonicalizeValue(record[key]);
    }
    return sorted;
  }
  return value;
}

export function serializeSortedNdjson(rows: readonly Record<string, unknown>[]): {
  ndjson: string;
  lines: string[];
  sha256: string;
} {
  const lines = rows.map((row) => JSON.stringify(canonicalizeValue(row))).sort();
  const ndjson = lines.length > 0 ? `${lines.join("\n")}\n` : "";
  const sha256 = createHash("sha256").update(ndjson, "utf-8").digest("hex");
  return { ndjson, lines, sha256 };
}

export async function archiveIdentityMapInReadOnlyTx(
  tx: TransactionSql,
  rawTable: string,
  clockIso: string,
): Promise<IdentityMapArchiveResult> {
  const target = parseTableTarget(rawTable);

  const found = await tx<{ qualified: string }[]>`
    SELECT (n.nspname || '.' || c.relname) AS qualified
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p')
      AND n.nspname = ${target.schema}
      AND c.relname = ${target.name}
    LIMIT 1
  `;

  if (found.length === 0) {
    throw new MapAbsentError(target.qualifiedName);
  }

  const rows = await tx<Record<string, unknown>[]>`
    SELECT * FROM ${tx(target.qualifiedName)}
  `;

  const { ndjson, lines, sha256 } = serializeSortedNdjson(rows);
  return {
    ndjson,
    lines,
    manifest: {
      table: target.qualifiedName,
      rowCount: lines.length,
      sha256,
      exportedAt: clockIso,
    },
  };
}

export interface ArchiveIdentityMapOptions {
  readonly table: string;
  readonly clock?: string;
  readonly adminUrl?: string;
}

export async function exportIdentityMapArchive(
  options: ArchiveIdentityMapOptions,
): Promise<IdentityMapArchiveResult> {
  const clockIso = options.clock ?? new Date().toISOString();
  return runWithReadOnlyScratch({ adminUrl: options.adminUrl }, async (tx) => {
    return archiveIdentityMapInReadOnlyTx(tx, options.table, clockIso);
  });
}

function parseCliArgs(argv: readonly string[]): {
  table: string;
  clock: string | undefined;
  adminUrl: string | undefined;
  outPath: string | undefined;
  manifestPath: string | undefined;
} {
  let table = "";
  let clock: string | undefined;
  let outPath: string | undefined;
  let manifestPath: string | undefined;
  const adminUrl = resolveScratchUrlFromArgsAndEnv(argv);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--table" && i + 1 < argv.length) {
      table = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--table=")) {
      table = arg.slice("--table=".length);
    } else if (arg === "--clock" && i + 1 < argv.length) {
      clock = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--clock=")) {
      clock = arg.slice("--clock=".length);
    } else if (arg === "--out" && i + 1 < argv.length) {
      outPath = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--out=")) {
      outPath = arg.slice("--out=".length);
    } else if (arg === "--manifest" && i + 1 < argv.length) {
      manifestPath = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--manifest=")) {
      manifestPath = arg.slice("--manifest=".length);
    }
  }

  return { table, clock, adminUrl, outPath, manifestPath };
}

async function main(): Promise<void> {
  const cli = parseCliArgs(process.argv.slice(2));
  if (!cli.table) {
    throw new Error("--table <map> is required");
  }
  const result = await exportIdentityMapArchive({
    table: cli.table,
    clock: cli.clock,
    adminUrl: cli.adminUrl,
  });

  if (cli.outPath) {
    const resolved = path.resolve(cli.outPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, result.ndjson, "utf-8");
  } else {
    process.stdout.write(result.ndjson);
  }

  const manifestJson = `${JSON.stringify(result.manifest, null, 2)}\n`;
  if (cli.manifestPath) {
    const resolved = path.resolve(cli.manifestPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, manifestJson, "utf-8");
  } else if (cli.outPath) {
    process.stdout.write(manifestJson);
  }
}

const isDirectEntry =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]).replace(/\\/g, "/").endsWith("/scripts/w13/identity-map-archive.ts");

if (isDirectEntry) {
  main().catch((err: unknown) => {
    if (err instanceof ScratchGuardError || err instanceof MapAbsentError) {
      process.stderr.write(`${err.message}\n`);
      process.exit(err.exitCode);
    }
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}
