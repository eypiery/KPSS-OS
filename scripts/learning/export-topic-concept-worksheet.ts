/**
 * W7-N (WAVE7_EXECUTION_BRIEF §4 "W7-N", D-W7-13, D-W7-16) — export the topic → concept mapping worksheet for the human
 * mapping exercise `W7-HUM-TOPIC-CONCEPT-MAPPING`:
 *
 *   <out>/topic-concept-worksheet.csv — 104 rows (subject_key, topic_key, topic_name, derived curriculum_topic_id, flag,
 *                                       EMPTY disposition, EMPTY concept_ids); `guncel` rows flagged KE_SUBJECT_MISSING;
 *   <out>/ke-concept-inventory.csv    — the KE concept inventory read READ-ONLY from the Core database.
 *
 * Nothing is pre-filled and no string matching is done. The curriculum is the bundled CurriculumVersion v1
 * (`@kpss/curriculum`).
 *
 * Usage:
 *   npx tsx scripts/learning/export-topic-concept-worksheet.ts --core-db-url postgres://…@127.0.0.1:<port>/<db> --out <dir>
 *     [--allow-non-local-read-only]
 *
 * The URL is an argument only (C25), local unless `--allow-non-local-read-only`. `--out` must not exist or be empty.
 * Exit codes: 0 = written; 2 = refused (arguments, URL, non-empty --out); 3 = failed (nothing left in --out).
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CANONICAL_TOPICS, CURRICULUM_VERSION } from "@kpss/curriculum";
import {
  buildTopicConceptWorksheet,
  formatInventoryCsv,
  formatWorksheetCsv,
  summarizeWorksheet,
} from "../../src/lib/migration/learning/topic-concept-worksheet";
import { openCoreInventoryDb, readKeConceptInventory } from "./lib/ke-concept-inventory-sql";

export const EXIT_OK = 0;
export const EXIT_REFUSED = 2;
export const EXIT_FAILED = 3;
export const WORKSHEET_FILE = "topic-concept-worksheet.csv";
export const INVENTORY_FILE = "ke-concept-inventory.csv";
export const WORKSHEET_USAGE = "Usage: export-topic-concept-worksheet --core-db-url <postgres URL> --out <dir> [--allow-non-local-read-only]";

export interface WorksheetCliOptions {
  readonly coreDbUrl: string;
  readonly out: string;
  readonly allowNonLocalReadOnly: boolean;
}

export function parseWorksheetArgs(argv: readonly string[]): WorksheetCliOptions | "help" {
  let coreDbUrl: string | undefined;
  let out: string | undefined;
  let allowNonLocalReadOnly = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help") return "help";
    else if (arg === "--core-db-url") coreDbUrl = argv[++i];
    else if (arg === "--out") out = argv[++i];
    else if (arg === "--allow-non-local-read-only") allowNonLocalReadOnly = true;
    else throw new Error(`unknown argument ${JSON.stringify(arg)}`);
  }
  if (!coreDbUrl) throw new Error("--core-db-url is required");
  if (!out) throw new Error("--out is required");
  if (fs.existsSync(out) && (!fs.statSync(out).isDirectory() || fs.readdirSync(out).length > 0)) {
    throw new Error("--out exists and is not an empty directory");
  }
  return { coreDbUrl, out, allowNonLocalReadOnly };
}

export interface WorksheetCliRun {
  readonly exitCode: number;
  readonly output: string;
}

export async function runWorksheetCli(argv: readonly string[]): Promise<WorksheetCliRun> {
  let options: WorksheetCliOptions | "help";
  let sql: ReturnType<typeof openCoreInventoryDb>;
  try {
    options = parseWorksheetArgs(argv);
    if (options === "help") return { exitCode: EXIT_OK, output: WORKSHEET_USAGE };
    sql = openCoreInventoryDb(options.coreDbUrl, options.allowNonLocalReadOnly);
  } catch (err) {
    return { exitCode: EXIT_REFUSED, output: `REFUSED: ${(err as Error).message}\n${WORKSHEET_USAGE}` };
  }
  const existed = fs.existsSync(options.out);
  try {
    const inventory = await readKeConceptInventory(sql);
    const rows = buildTopicConceptWorksheet(CANONICAL_TOPICS, CURRICULUM_VERSION, inventory.keSubjects);
    fs.mkdirSync(options.out, { recursive: true });
    fs.writeFileSync(path.join(options.out, WORKSHEET_FILE), formatWorksheetCsv(rows), "utf8");
    fs.writeFileSync(path.join(options.out, INVENTORY_FILE), formatInventoryCsv(inventory.concepts), "utf8");
    return { exitCode: EXIT_OK, output: JSON.stringify(summarizeWorksheet(rows, inventory.concepts, inventory.keSubjects), null, 2) };
  } catch (err) {
    for (const f of [WORKSHEET_FILE, INVENTORY_FILE]) fs.rmSync(path.join(options.out, f), { force: true });
    if (!existed) fs.rmSync(options.out, { recursive: true, force: true });
    const code = (err as { code?: unknown })?.code;
    return { exitCode: EXIT_FAILED, output: `FAILED: ${(err as Error).message}${typeof code === "string" ? ` (${code})` : ""}` };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runWorksheetCli(process.argv.slice(2)).then(
    (run) => {
      process.stdout.write(`${run.output}\n`);
      process.exit(run.exitCode);
    },
    (error: unknown) => {
      console.error(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
      process.exit(EXIT_FAILED);
    },
  );
}
