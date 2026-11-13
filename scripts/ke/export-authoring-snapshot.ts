/**
 * W5-E (WAVE5_EXECUTION_BRIEF §4 "W5-E", §7 W3-6) — export the Core Knowledge Engine AUTHORING SNAPSHOT of a LOCAL,
 * disposable database as the page files the Spring backfill reads (`FileLegacyAuthoringSnapshotSource`, W5-F).
 *
 * Layout (W3-6, binding): the output directory holds ONLY page files — one `KeGetAuthoringSnapshotResponse` page per
 * `page-NNNNNN.json` (1-based, zero-padded to six digits, so ascending file-name order = page order), every page with
 * the SAME watermark, `nextCursor = null` only on the last page, every one of the 32 tables emitted at least once.
 * Each file is the RFC 8785 canonical JSON of its page (no trailing newline), so a fixed database state always yields
 * byte-identical files. The run summary (watermark, page count, row counts, the T4 body-number census) goes to stdout,
 * never into the directory (the importer treats every `*.json` file there as a page).
 *
 * Safety (the scripts/export-curriculum-snapshot.ts precedent):
 *  - LOCAL ONLY: `DATABASE_URL` must name localhost / 127.0.0.0/8 / ::1 / *.localhost or a unix socket; anything else
 *    is refused before a connection is opened. No dotenv.
 *  - READ ONLY: one `REPEATABLE READ READ ONLY` transaction (src/lib/knowledge-engine/authoring-snapshot.ts).
 *  - The output directory must not exist or be empty. Pages are written to a sibling staging directory that is renamed
 *    into place only after the whole export succeeded, so a failed run never leaves a half snapshot behind.
 *  - Fails closed (exit 1) on schema drift, a row without strict JSON, or a LOSSY number (T4).
 *
 * Usage:  DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54322/postgres \
 *           npx tsx scripts/ke/export-authoring-snapshot.ts --out <dir> [--page-size 1-1000]
 */

import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { keCanonicalJson, type KeGetAuthoringSnapshotResponse } from "@kpss/contracts";
import {
  assertLocalPostgresUrl,
  exportKeAuthoringSnapshot,
  kePostgresJsRunner,
  type KeAuthoringSnapshotExport,
  type KeSqlRunner,
} from "../../src/lib/knowledge-engine/authoring-snapshot";

const MAX_PAGES = 999_999;

/** The file name of the page at 0-based `index`: `page-000001.json` for the first page. */
export function keSnapshotPageFileName(index: number): string {
  if (!Number.isInteger(index) || index < 0 || index >= MAX_PAGES) throw new Error(`page index ${index} is outside 0-${MAX_PAGES - 1}`);
  return `page-${String(index + 1).padStart(6, "0")}.json`;
}

/** The exact bytes of one page file: the RFC 8785 canonical JSON of the page. */
export function serializeKeSnapshotPage(page: KeGetAuthoringSnapshotResponse): string {
  return keCanonicalJson(page);
}

function assertUsableOutputDirectory(dir: string): void {
  if (!fs.existsSync(dir)) return;
  if (!fs.statSync(dir).isDirectory()) throw new Error("--out exists and is not a directory");
  if (fs.readdirSync(dir).length > 0) throw new Error("--out is not empty: refusing to mix two snapshots in one directory");
}

/**
 * Exports the snapshot through `runner` into `outDir` (see the file header). Returns the export summary; on any failure
 * nothing is left at `outDir` (beyond an empty directory that already existed).
 */
export async function exportKeAuthoringSnapshotToDirectory(
  runner: KeSqlRunner,
  outDir: string,
  options: { pageSize?: number } = {},
): Promise<KeAuthoringSnapshotExport> {
  const target = path.resolve(outDir);
  assertUsableOutputDirectory(target);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const staging = fs.mkdtempSync(`${target}.partial-`);
  try {
    const summary = await exportKeAuthoringSnapshot(runner, {
      pageSize: options.pageSize,
      onPage: (page, index) => fs.writeFileSync(path.join(staging, keSnapshotPageFileName(index)), serializeKeSnapshotPage(page), "utf-8"),
    });
    assertUsableOutputDirectory(target);
    if (fs.existsSync(target)) fs.rmdirSync(target);
    fs.renameSync(staging, target);
    return summary;
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true });
    throw error;
  }
}

function parsePageSize(argv: readonly string[]): number | undefined {
  const index = argv.indexOf("--page-size");
  if (index < 0) return undefined;
  const value = Number(argv[index + 1]);
  if (!Number.isInteger(value) || value < 1 || value > 1000) throw new Error("--page-size needs an integer 1-1000");
  return value;
}

async function main(argv: readonly string[]): Promise<void> {
  const outIndex = argv.indexOf("--out");
  const outDir = outIndex >= 0 ? argv[outIndex + 1] : undefined;
  if (!outDir) throw new Error("--out <directory> is required");
  const pageSize = parsePageSize(argv);

  const databaseUrl = process.env.DATABASE_URL;
  assertLocalPostgresUrl(databaseUrl, "export-authoring-snapshot"); // before any connection is opened

  const sql = postgres(databaseUrl as string, { max: 1, prepare: false, onnotice: () => undefined });
  try {
    const summary = await exportKeAuthoringSnapshotToDirectory(kePostgresJsRunner(sql), outDir, { pageSize });
    process.stdout.write(`${JSON.stringify({ format: "ke-authoring-snapshot-export/v1", outDir: path.resolve(outDir), ...summary }, null, 2)}\n`);
  } finally {
    await sql.end({ timeout: 1 });
  }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/ke/export-authoring-snapshot.ts")) {
  main(process.argv.slice(2)).catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : "export-authoring-snapshot failed");
    process.exit(1);
  });
}
