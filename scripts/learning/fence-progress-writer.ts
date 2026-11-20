/**
 * W7-N (WAVE7_EXECUTION_BRIEF §4 "W7-N", §3.6 item 4) — install (or, for the local pre-authority drill only, remove) the
 * progress-api writer fence: one statement-level `BEFORE INSERT/UPDATE/DELETE/TRUNCATE` trigger per Learning table
 * (`study_sessions`, `wrong_answers`, `sr_items`, `sr_reviews`, `user_topic_progress`) raising `LEARNING_AUTHORITY_MOVED`,
 * `ENABLE ALWAYS` so it fires for the owner too. The verdict comes from `verify-progress-fence.ts`, never from here.
 *
 * LOCAL PRE-AUTHORITY DRILL ONLY. `--unfence` is NOT the §M17.4 rollback (traffic fallback; re-enabling progress-api as a
 * writer after an authoritative Spring write needs the §M36 reverse-sync, W7-EXT-CUTOVER). Production runs are
 * W7-EXT-WRITER-FENCE.
 *
 * Usage:
 *   npx tsx scripts/learning/fence-progress-writer.ts --progress-db-url postgres://…@127.0.0.1:<port>/<db>
 *     [--lock-timeout-ms n] [--statement-timeout-ms n]
 *   npx tsx scripts/learning/fence-progress-writer.ts --progress-db-url … --unfence --confirm-local-pre-authority-drill
 *
 * Exit codes: 0 = change applied and the catalog shows the expected state; 1 = not applied (timeout / error) or state
 * unknown (run verify-progress-fence); 2 = refused (arguments, non-local URL, --unfence without the confirmation).
 */

import { pathToFileURL } from "node:url";
import {
  PRE_AUTHORITY_DRILL_NOTICE,
  assessFenceCatalog,
  classifyFenceChangeFailure,
  formatFenceReport,
  type FenceChangeOutcome,
} from "../../src/lib/migration/learning/progress-fence";
import {
  DEFAULT_FENCE_TIMEOUTS,
  describePgFailure,
  installProgressWriterFence,
  openLocalProgressDb,
  readFenceCatalog,
  removeProgressWriterFence,
} from "./lib/progress-fence-sql";

export const EXIT_OK = 0;
export const EXIT_NOT_APPLIED = 1;
export const EXIT_REFUSED = 2;

export const FENCE_USAGE = [
  "Usage: fence-progress-writer --progress-db-url <local postgres URL> [--lock-timeout-ms n] [--statement-timeout-ms n]",
  "       fence-progress-writer --progress-db-url <local postgres URL> --unfence --confirm-local-pre-authority-drill",
  "",
  PRE_AUTHORITY_DRILL_NOTICE,
].join("\n");

export interface FenceCliOptions {
  readonly progressDbUrl: string;
  readonly unfence: boolean;
  readonly lockTimeoutMs: number;
  readonly statementTimeoutMs: number;
}

export class FenceCliRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FenceCliRefusedError";
  }
}

function intArg(value: string | undefined, flag: string): number {
  if (value === undefined || !/^\d+$/.test(value)) throw new FenceCliRefusedError(`${flag} needs a positive integer`);
  return Number(value);
}

export function parseFenceArgs(argv: readonly string[]): FenceCliOptions | "help" {
  let progressDbUrl: string | undefined;
  let unfence = false;
  let confirmed = false;
  let lockTimeoutMs = DEFAULT_FENCE_TIMEOUTS.lockTimeoutMs;
  let statementTimeoutMs = DEFAULT_FENCE_TIMEOUTS.statementTimeoutMs;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case "--help":
        return "help";
      case "--progress-db-url":
        progressDbUrl = argv[++i];
        break;
      case "--unfence":
        unfence = true;
        break;
      case "--confirm-local-pre-authority-drill":
        confirmed = true;
        break;
      case "--lock-timeout-ms":
        lockTimeoutMs = intArg(argv[++i], arg);
        break;
      case "--statement-timeout-ms":
        statementTimeoutMs = intArg(argv[++i], arg);
        break;
      default:
        throw new FenceCliRefusedError(`unknown argument ${JSON.stringify(arg)}`);
    }
  }
  if (!progressDbUrl) throw new FenceCliRefusedError("--progress-db-url is required");
  if (unfence && !confirmed) {
    throw new FenceCliRefusedError("--unfence requires --confirm-local-pre-authority-drill (valid only while Spring has accepted no Learning write)");
  }
  return { progressDbUrl, unfence, lockTimeoutMs, statementTimeoutMs };
}

export interface FenceCliRun {
  readonly exitCode: number;
  readonly output: string;
}

/** Runs the CLI in-process (the test entry point). Never throws for a refused or failed run: the exit code says it. */
export async function runFenceCli(argv: readonly string[]): Promise<FenceCliRun> {
  let options: FenceCliOptions | "help";
  try {
    options = parseFenceArgs(argv);
  } catch (err) {
    return { exitCode: EXIT_REFUSED, output: `REFUSED: ${(err as Error).message}\n\n${FENCE_USAGE}` };
  }
  if (options === "help") return { exitCode: EXIT_OK, output: FENCE_USAGE };

  let sql: ReturnType<typeof openLocalProgressDb>;
  try {
    sql = openLocalProgressDb(options.progressDbUrl);
  } catch (err) {
    return { exitCode: EXIT_REFUSED, output: `REFUSED: ${(err as Error).message}\n\n${FENCE_USAGE}` };
  }

  const action = options.unfence ? "UNFENCE" : "FENCE";
  let outcome: FenceChangeOutcome = "APPLIED";
  let failure: string | null = null;
  try {
    const timeouts = { lockTimeoutMs: options.lockTimeoutMs, statementTimeoutMs: options.statementTimeoutMs };
    if (options.unfence) await removeProgressWriterFence(sql, timeouts);
    else await installProgressWriterFence(sql, timeouts);
  } catch (err) {
    const { sqlState, connectionLost } = describePgFailure(err);
    outcome = classifyFenceChangeFailure(sqlState, connectionLost);
    failure = sqlState ?? (connectionLost ? "CONNECTION_LOST" : "ERROR");
  }

  let catalog: ReturnType<typeof assessFenceCatalog> | null = null;
  try {
    catalog = assessFenceCatalog(await readFenceCatalog(sql));
  } catch {
    catalog = null;
  } finally {
    await sql.end({ timeout: 5 });
  }

  const expectedStateReached =
    catalog !== null && (options.unfence ? catalog.tables.every((t) => t.state === "TRIGGER_MISSING") : catalog.complete);
  const exitCode = outcome === "APPLIED" && expectedStateReached ? EXIT_OK : EXIT_NOT_APPLIED;
  const report = {
    tool: "w7-fence-progress-writer",
    action,
    outcome,
    failure,
    catalog: catalog === null ? "UNREAD" : catalog.tables,
    expectedStateReached,
    next: "Run verify-progress-fence: only its verdict says FENCED or NOT_FENCED.",
    notice: PRE_AUTHORITY_DRILL_NOTICE,
  };
  return { exitCode, output: formatFenceReport(report) };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runFenceCli(process.argv.slice(2)).then(
    (run) => {
      process.stdout.write(`${run.output}\n`);
      process.exit(run.exitCode);
    },
    (error: unknown) => {
      console.error(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
      process.exit(EXIT_NOT_APPLIED);
    },
  );
}
