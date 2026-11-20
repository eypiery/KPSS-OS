/**
 * W7-N (WAVE7_EXECUTION_BRIEF §4 "W7-N", C22, D-W7-12, Risk 13) — the READ-ONLY Progress topic reference census.
 *
 * Per dataset (`study_sessions`, `wrong_answers`, `sr_items`, `user_topic_progress`, `sr_reviews`): rows, learners,
 * canonical key / legacy UUID / unknown string / konu-NULL counts, subject mismatches, `guncel` usage, orphan reviews;
 * plus the distinct canonical keys in use and the learner count. One `REPEATABLE READ READ ONLY` transaction. The report
 * holds COUNTS ONLY — no learner id, row id or row value.
 *
 * Usage:
 *   npx tsx scripts/learning/progress-topic-reference-census.ts --progress-db-url postgres://…@127.0.0.1:<port>/<db>
 *     [--strict] [--out <report.json>] [--allow-non-local-read-only]
 *
 * The URL is an argument only (C25) and must be local unless `--allow-non-local-read-only` is given (the operator's
 * W7-EXT-TOPIC-CENSUS run; the transaction stays READ ONLY either way).
 *
 * Exit codes: 0 = done (and, with --strict, no quarantine class present); 1 = --strict and a quarantine class is present;
 * 2 = refused (arguments, URL); 3 = failed.
 */

import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { CANONICAL_TOPICS } from "@kpss/curriculum";
import {
  buildCanonicalTopicIndex,
  buildTopicReferenceCensus,
  formatTopicReferenceCensus,
  selectStrictGroups,
  type TopicReferenceCensusReport,
} from "../../src/lib/migration/learning/topic-reference-census";
import { openCensusDb, readTopicReferenceCensus } from "./lib/topic-reference-census-sql";

export const EXIT_OK = 0;
export const EXIT_STRICT_FAILED = 1;
export const EXIT_REFUSED = 2;
export const EXIT_FAILED = 3;

export const CENSUS_USAGE =
  "Usage: progress-topic-reference-census --progress-db-url <postgres URL> [--strict] [--out <report.json>] [--allow-non-local-read-only]";

export interface CensusCliOptions {
  readonly progressDbUrl: string;
  readonly strict: boolean;
  readonly out: string | null;
  readonly allowNonLocalReadOnly: boolean;
}

export function parseCensusArgs(argv: readonly string[]): CensusCliOptions | "help" {
  let progressDbUrl: string | undefined;
  let strict = false;
  let out: string | null = null;
  let allowNonLocalReadOnly = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help") return "help";
    else if (arg === "--progress-db-url") progressDbUrl = argv[++i];
    else if (arg === "--strict") strict = true;
    else if (arg === "--allow-non-local-read-only") allowNonLocalReadOnly = true;
    else if (arg === "--out") {
      out = argv[++i] ?? null;
      if (!out) throw new Error("--out needs a file path");
    } else throw new Error(`unknown argument ${JSON.stringify(arg)}`);
  }
  if (!progressDbUrl) throw new Error("--progress-db-url is required");
  return { progressDbUrl, strict, out, allowNonLocalReadOnly };
}

export interface CensusCliRun {
  readonly exitCode: number;
  readonly output: string;
  readonly report: TopicReferenceCensusReport | null;
}

export async function runCensusCli(argv: readonly string[]): Promise<CensusCliRun> {
  let options: CensusCliOptions | "help";
  let sql: ReturnType<typeof openCensusDb>;
  try {
    options = parseCensusArgs(argv);
    if (options === "help") return { exitCode: EXIT_OK, output: CENSUS_USAGE, report: null };
    sql = openCensusDb(options.progressDbUrl, options.allowNonLocalReadOnly);
  } catch (err) {
    return { exitCode: EXIT_REFUSED, output: `REFUSED: ${(err as Error).message}\n${CENSUS_USAGE}`, report: null };
  }
  try {
    const index = buildCanonicalTopicIndex(CANONICAL_TOPICS);
    const input = await readTopicReferenceCensus(sql, (groups) => selectStrictGroups(groups, index));
    const report = buildTopicReferenceCensus(input, index);
    const output = formatTopicReferenceCensus(report);
    if (options.out) fs.writeFileSync(options.out, `${output}\n`, "utf8");
    return { exitCode: options.strict && report.strict.wouldFail ? EXIT_STRICT_FAILED : EXIT_OK, output, report };
  } catch (err) {
    const code = (err as { code?: unknown })?.code;
    return { exitCode: EXIT_FAILED, output: `FAILED: census could not complete${typeof code === "string" ? ` (${code})` : ""}`, report: null };
  } finally {
    await sql.end({ timeout: 5 });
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
