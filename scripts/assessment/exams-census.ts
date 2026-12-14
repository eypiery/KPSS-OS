/**
 * W9-N (WAVE9_EXECUTION_BRIEF §4 "W9-N", §2.2 D-W9-13) — the READ-ONLY Exams historical census:
 *  - exams per `type` (`genel_deneme`, `gy_brans`, `gk_brans`, `konu_denemesi`, `unknown`);
 *  - subject/topic ids by mapping status (`MAPPED` / `UNMAPPED` against a Core curriculum snapshot or Curriculum
 *    Registry DB, or `UNMAPPED` when none is supplied);
 *  - observed local maxima (D-W9-13): max exams per user, max subject results per exam, max topic results per exam;
 *  - users without an `exams_stream` row and users with an `exams_stream` row and no exams.
 *
 * One `REPEATABLE READ READ ONLY` snapshot; the report holds COUNTS ONLY — no learner id, exam id, subject id,
 * topic id or row value is ever printed.
 *
 * Usage:
 *   npx tsx scripts/assessment/exams-census.ts --exams-db-url postgres://...@127.0.0.1:<port>/<db>
 *     [--curriculum-snapshot <snapshot.json>] [--curriculum-db-url <postgres URL>] [--curriculum-version-id <uuid>]
 *     [--strict] [--out <report.json>] [--allow-non-local-read-only]
 *
 * Exit codes: 0 = done (and, with `--strict`, no unmapped subject/topic or unknown exam type); 1 = `--strict` and
 * unmapped references or unknown types exist; 2 = refused (arguments, non-local URL, unreadable snapshot); 3 = failed.
 */

import fs from "node:fs";
import { pathToFileURL } from "node:url";
import {
  EMPTY_LEGACY_CURRICULUM_INDEX,
  KPSS_V1_CURRICULUM_VERSION_ID,
  buildExamsCensus,
  buildLegacyCurriculumIndexFromDbRows,
  censusExitCode,
  formatExamsCensusReport,
  parseCurriculumSnapshotJson,
  type ExamsCensusReport,
  type LegacyCurriculumIdIndex,
} from "../../src/lib/migration/assessment/exams-census";
import { openExamsCensusDb, readCurriculumLegacyIds, readExamsCensus } from "./lib/exams-census-sql";

export const EXIT_OK = 0;
export const EXIT_STRICT_FAILED = 1;
export const EXIT_REFUSED = 2;
export const EXIT_FAILED = 3;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const CENSUS_USAGE = [
  "Usage: exams-census --exams-db-url <postgres URL> [--curriculum-snapshot <path>] [--curriculum-db-url <postgres URL>]",
  "                    [--curriculum-version-id <uuid>] [--strict] [--out <report.json>] [--allow-non-local-read-only]",
  "",
  "Read-only. Reports exams per type, subject/topic ids by mapping status, observed local maxima, users without an",
  "exams_stream row, and users with an exams_stream row and no exams.",
].join("\n");

export interface CensusCliOptions {
  readonly examsDbUrl: string;
  readonly curriculumSnapshot: string | null;
  readonly curriculumDbUrl: string | null;
  readonly curriculumVersionId: string;
  readonly strict: boolean;
  readonly out: string | null;
  readonly allowNonLocalReadOnly: boolean;
}

export class CensusCliRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CensusCliRefusedError";
  }
}

export function parseCensusArgs(argv: readonly string[]): CensusCliOptions | "help" {
  let examsDbUrl: string | undefined;
  let curriculumSnapshot: string | null = null;
  let curriculumDbUrl: string | null = null;
  let curriculumVersionId: string = KPSS_V1_CURRICULUM_VERSION_ID;
  let strict = false;
  let out: string | null = null;
  let allowNonLocalReadOnly = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case "--help":
        return "help";
      case "--exams-db-url":
        examsDbUrl = argv[++i];
        break;
      case "--curriculum-snapshot": {
        const v = argv[++i];
        if (!v) throw new CensusCliRefusedError("--curriculum-snapshot needs a file path");
        curriculumSnapshot = v;
        break;
      }
      case "--curriculum-db-url": {
        const v = argv[++i];
        if (!v) throw new CensusCliRefusedError("--curriculum-db-url needs a postgres URL");
        curriculumDbUrl = v;
        break;
      }
      case "--curriculum-version-id": {
        const v = argv[++i];
        if (!v || !UUID_RE.test(v)) throw new CensusCliRefusedError("--curriculum-version-id needs a UUID");
        curriculumVersionId = v.toLowerCase();
        break;
      }
      case "--strict":
        strict = true;
        break;
      case "--allow-non-local-read-only":
        allowNonLocalReadOnly = true;
        break;
      case "--out": {
        const v = argv[++i];
        if (!v) throw new CensusCliRefusedError("--out needs a file path");
        out = v;
        break;
      }
      default:
        throw new CensusCliRefusedError(`unknown argument ${JSON.stringify(arg)}`);
    }
  }
  if (!examsDbUrl) throw new CensusCliRefusedError("--exams-db-url is required");
  if (curriculumSnapshot !== null && curriculumDbUrl !== null) {
    throw new CensusCliRefusedError("--curriculum-snapshot and --curriculum-db-url are mutually exclusive");
  }
  return {
    examsDbUrl,
    curriculumSnapshot,
    curriculumDbUrl,
    curriculumVersionId,
    strict,
    out,
    allowNonLocalReadOnly,
  };
}

export interface CensusCliRun {
  readonly exitCode: number;
  readonly output: string;
  readonly report: ExamsCensusReport | null;
}

/** Runs the CLI in-process (the test entry point). Never throws: the exit code says it. */
export async function runCensusCli(argv: readonly string[]): Promise<CensusCliRun> {
  let options: CensusCliOptions | "help";
  let examsSql: ReturnType<typeof openExamsCensusDb>;
  let curriculumSql: ReturnType<typeof openExamsCensusDb> | null = null;
  let index: LegacyCurriculumIdIndex = EMPTY_LEGACY_CURRICULUM_INDEX;

  try {
    options = parseCensusArgs(argv);
    if (options === "help") return { exitCode: EXIT_OK, output: CENSUS_USAGE, report: null };
    if (options.curriculumSnapshot !== null) {
      let raw: string;
      try {
        raw = fs.readFileSync(options.curriculumSnapshot, "utf8");
      } catch {
        throw new CensusCliRefusedError("--curriculum-snapshot file is not readable");
      }
      index = parseCurriculumSnapshotJson(raw);
    }
    examsSql = openExamsCensusDb(options.examsDbUrl, options.allowNonLocalReadOnly, "--exams-db-url");
    if (options.curriculumDbUrl !== null) {
      curriculumSql = openExamsCensusDb(options.curriculumDbUrl, options.allowNonLocalReadOnly, "--curriculum-db-url");
    }
  } catch (err) {
    return { exitCode: EXIT_REFUSED, output: `REFUSED: ${(err as Error).message}\n\n${CENSUS_USAGE}`, report: null };
  }

  try {
    if (curriculumSql !== null) {
      const dbRows = await readCurriculumLegacyIds(curriculumSql, options.curriculumVersionId);
      index = buildLegacyCurriculumIndexFromDbRows(dbRows);
    }
    const input = await readExamsCensus(examsSql);
    const report = buildExamsCensus(input, index);
    const output = formatExamsCensusReport(report);
    if (options.out) fs.writeFileSync(options.out, `${output}\n`, "utf8");
    return { exitCode: censusExitCode(report, options.strict), output, report };
  } catch (err) {
    const code = (err as { code?: unknown })?.code;
    return {
      exitCode: EXIT_FAILED,
      output: `FAILED: census could not complete${typeof code === "string" ? ` (${code})` : ""}`,
      report: null,
    };
  } finally {
    await Promise.allSettled([examsSql.end({ timeout: 5 }), ...(curriculumSql ? [curriculumSql.end({ timeout: 5 })] : [])]);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runCensusCli(process.argv.slice(2)).then(
    (run) => {
      process.stdout.write(`${run.output}\n`);
      process.exit(run.exitCode);
    },
    (error: unknown) => {
      console.error(error instanceof Error ? error.name : "census failed");
      process.exit(EXIT_FAILED);
    },
  );
}
