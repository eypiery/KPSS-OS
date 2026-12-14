/**
 * W8-N (WAVE8_EXECUTION_BRIEF §4 "W8-N", §2 T11, §1 C19) — the local, read-only carryover-ledger census of a Planner
 * database (given by argument): the T11 anomaly counts (`CARRIED_OUT_WITHOUT_CHILD`, `LINK_OF_NEITHER_KIND`,
 * `LINK_PARENT_MISSING`, `PARENT_NOT_CARRIED_OUT`, `TASK_DAY_MISSING`) and, separately, `restDayResets` (REST_DAY links
 * whose parent count is > 0: the C19 bypass, informational, never an anomaly). Link kinds are counted
 * (`CARRYOVER` / `REST_DAY`); `--as-of YYYY-MM-DD` adds the `blocked` count (no wall clock).
 *
 * One `REPEATABLE READ READ ONLY` snapshot; the report holds counts only — no identifier and no row value. The census on
 * real data is W8-EXT-LEDGER-CENSUS.
 *
 * Usage:
 *   npx tsx scripts/planner/planner-carry-ledger-census.ts --planner-db-url postgres://…@127.0.0.1:<port>/<db>
 *     [--as-of YYYY-MM-DD] [--strict] [--page-size n]
 *
 * Exit codes: 0 = census written (with `--strict`: and no anomaly); 1 = `--strict` and at least one anomaly, or the read
 * failed; 2 = refused (arguments, non-local URL).
 */

import { pathToFileURL } from "node:url";
import { CarryLedgerCensus, censusExitCode, formatCensusReport } from "../../src/lib/migration/planner/carry-ledger-census";
import { readCarryLedgerCensusRows } from "./lib/carry-ledger-census-sql";
import { openLocalPlannerDb } from "./lib/planner-fence-sql";

export const EXIT_OK = 0;
export const EXIT_ANOMALY_OR_FAILURE = 1;
export const EXIT_REFUSED = 2;
export const DEFAULT_PAGE_SIZE = 500;

export const CENSUS_USAGE = [
  "Usage: planner-carry-ledger-census --planner-db-url <local postgres URL> [--as-of YYYY-MM-DD] [--strict] [--page-size n]",
  "",
  "Read-only. Reports the T11 carryover-ledger anomaly counts and, separately, restDayResets (C19; never an anomaly).",
].join("\n");

export class CensusCliRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CensusCliRefusedError";
  }
}

export interface CensusCliOptions {
  readonly plannerDbUrl: string;
  readonly asOf: string | null;
  readonly strict: boolean;
  readonly pageSize: number;
}

export function parseCensusArgs(argv: readonly string[]): CensusCliOptions | "help" {
  let plannerDbUrl: string | undefined;
  let asOf: string | null = null;
  let strict = false;
  let pageSize = DEFAULT_PAGE_SIZE;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case "--help":
        return "help";
      case "--planner-db-url":
        plannerDbUrl = argv[++i];
        break;
      case "--as-of": {
        const v = argv[++i];
        if (v === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) {
          throw new CensusCliRefusedError("--as-of needs a YYYY-MM-DD date");
        }
        asOf = v;
        break;
      }
      case "--strict":
        strict = true;
        break;
      case "--page-size": {
        const v = argv[++i];
        if (v === undefined || !/^\d+$/.test(v) || Number(v) < 1 || Number(v) > 5_000) throw new CensusCliRefusedError("--page-size needs an integer in 1..5000");
        pageSize = Number(v);
        break;
      }
      default:
        throw new CensusCliRefusedError(`unknown argument ${JSON.stringify(arg)}`);
    }
  }
  if (!plannerDbUrl) throw new CensusCliRefusedError("--planner-db-url is required");
  return { plannerDbUrl, asOf, strict, pageSize };
}

export interface CensusCliRun {
  readonly exitCode: number;
  readonly output: string;
}

/** Runs the CLI in-process (the test entry point). Never throws: the exit code says it. */
export async function runCensusCli(argv: readonly string[]): Promise<CensusCliRun> {
  let options: CensusCliOptions | "help";
  let sql: ReturnType<typeof openLocalPlannerDb>;
  try {
    options = parseCensusArgs(argv);
    if (options === "help") return { exitCode: EXIT_OK, output: CENSUS_USAGE };
    sql = openLocalPlannerDb(options.plannerDbUrl);
  } catch (err) {
    return { exitCode: EXIT_REFUSED, output: `REFUSED: ${(err as Error).message}\n\n${CENSUS_USAGE}` };
  }
  const census = new CarryLedgerCensus(options.asOf);
  try {
    await readCarryLedgerCensusRows(sql, options.pageSize, (rows) => {
      census.addLearner(rows.days, rows.tasks);
    });
  } catch (err) {
    const code = (err as { code?: unknown })?.code;
    return {
      exitCode: EXIT_ANOMALY_OR_FAILURE,
      output: formatCensusReport({ tool: "w8-planner-carry-ledger-census", outcome: "READ_FAILED", failure: typeof code === "string" ? code : "ERROR" }),
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
  const report = census.report();
  return {
    exitCode: censusExitCode(report, options.strict),
    output: formatCensusReport({ tool: "w8-planner-carry-ledger-census", outcome: "COMPLETED", asOf: options.asOf, strict: options.strict, ...report }),
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runCensusCli(process.argv.slice(2)).then(
    (run) => {
      process.stdout.write(`${run.output}\n`);
      process.exit(run.exitCode);
    },
    (error: unknown) => {
      console.error(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
      process.exit(EXIT_ANOMALY_OR_FAILURE);
    },
  );
}
