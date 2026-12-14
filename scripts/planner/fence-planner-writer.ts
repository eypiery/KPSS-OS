/**
 * W8-N (WAVE8_EXECUTION_BRIEF §4 "W8-N", §3.6 item 4) — install (or, for the local pre-authority drill only, remove) the
 * planner-api writer fence: one statement-level `BEFORE INSERT/UPDATE/DELETE/TRUNCATE` trigger on each of the two
 * business tables (`program_days`, `tasks`) raising `PLANNER_AUTHORITY_MOVED`, `ENABLE ALWAYS` so it fires for the owner
 * too. `domain_outbox`, `planner_stream`, `planner_fact_stream` and `domain_outbox_platform_delivery` stay writable, so
 * both relays keep draining what was committed before the fence. The verdict comes from `verify-planner-fence.ts`,
 * never from here.
 *
 * LOCAL PRE-AUTHORITY DRILL ONLY. `--unfence` refuses once the Spring-write marker exists and is NOT the cutover
 * rollback (traffic fallback; re-enabling planner-api as a writer after an authoritative Spring write needs the §M36
 * reverse-sync, W8-EXT-CUTOVER). Production runs are W8-EXT-WRITER-FENCE.
 *
 * Usage:
 *   npx tsx scripts/planner/fence-planner-writer.ts --planner-db-url postgres://…@127.0.0.1:<port>/<db> --fence
 *     [--lock-timeout-ms n] [--statement-timeout-ms n]
 *   npx tsx scripts/planner/fence-planner-writer.ts --planner-db-url … --unfence --confirm-local-pre-authority-drill
 *   npx tsx scripts/planner/fence-planner-writer.ts --planner-db-url … --record-spring-write-marker
 *     --confirm-spring-accepted-authoritative-write
 *
 * Exit codes: 0 = change applied and the catalog shows the expected state; 1 = not applied (timeout / error) or state
 * unknown (run verify-planner-fence); 2 = refused (arguments, non-local URL, a missing confirmation, or --unfence after
 * the Spring-write marker).
 */

import { pathToFileURL } from "node:url";
import {
  PRE_AUTHORITY_DRILL_NOTICE,
  assessFenceCatalog,
  classifyFenceChangeFailure,
  formatFenceReport,
  isUnfencedCatalog,
  type FenceChangeOutcome,
} from "../../src/lib/migration/planner/planner-fence";
import {
  DEFAULT_FENCE_TIMEOUTS,
  SpringWriteMarkerRefusal,
  describePgFailure,
  installPlannerWriterFence,
  openLocalPlannerDb,
  readFenceCatalog,
  readSpringWriteMarker,
  recordSpringWriteMarker,
  removePlannerWriterFence,
} from "./lib/planner-fence-sql";

export const EXIT_OK = 0;
export const EXIT_NOT_APPLIED = 1;
export const EXIT_REFUSED = 2;

export const FENCE_USAGE = [
  "Usage: fence-planner-writer --planner-db-url <local postgres URL> --fence [--lock-timeout-ms n] [--statement-timeout-ms n]",
  "       fence-planner-writer --planner-db-url <local postgres URL> --unfence --confirm-local-pre-authority-drill",
  "       fence-planner-writer --planner-db-url <local postgres URL> --record-spring-write-marker --confirm-spring-accepted-authoritative-write",
  "",
  "Fences ONLY program_days and tasks; domain_outbox, planner_stream, planner_fact_stream and",
  "domain_outbox_platform_delivery stay writable so the relays drain every fact committed before the fence.",
  "",
  PRE_AUTHORITY_DRILL_NOTICE,
].join("\n");

export type FenceAction = "FENCE" | "UNFENCE" | "RECORD_SPRING_WRITE_MARKER";

export interface FenceCliOptions {
  readonly plannerDbUrl: string;
  readonly action: FenceAction;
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
  let plannerDbUrl: string | undefined;
  const actions: FenceAction[] = [];
  let confirmedDrill = false;
  let confirmedSpringWrite = false;
  let lockTimeoutMs = DEFAULT_FENCE_TIMEOUTS.lockTimeoutMs;
  let statementTimeoutMs = DEFAULT_FENCE_TIMEOUTS.statementTimeoutMs;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case "--help":
        return "help";
      case "--planner-db-url":
        plannerDbUrl = argv[++i];
        break;
      case "--fence":
        actions.push("FENCE");
        break;
      case "--unfence":
        actions.push("UNFENCE");
        break;
      case "--record-spring-write-marker":
        actions.push("RECORD_SPRING_WRITE_MARKER");
        break;
      case "--confirm-local-pre-authority-drill":
        confirmedDrill = true;
        break;
      case "--confirm-spring-accepted-authoritative-write":
        confirmedSpringWrite = true;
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
  if (!plannerDbUrl) throw new FenceCliRefusedError("--planner-db-url is required");
  if (actions.length !== 1) throw new FenceCliRefusedError("exactly one of --fence, --unfence, --record-spring-write-marker is required");
  const action = actions[0];
  if (action === "UNFENCE" && !confirmedDrill) {
    throw new FenceCliRefusedError("--unfence requires --confirm-local-pre-authority-drill (valid only while Spring has accepted no Planner write)");
  }
  if (action === "RECORD_SPRING_WRITE_MARKER" && !confirmedSpringWrite) {
    throw new FenceCliRefusedError("--record-spring-write-marker requires --confirm-spring-accepted-authoritative-write (it can never be undone by this tool)");
  }
  return { plannerDbUrl, action, lockTimeoutMs, statementTimeoutMs };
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

  let sql: ReturnType<typeof openLocalPlannerDb>;
  try {
    sql = openLocalPlannerDb(options.plannerDbUrl);
  } catch (err) {
    return { exitCode: EXIT_REFUSED, output: `REFUSED: ${(err as Error).message}\n\n${FENCE_USAGE}` };
  }

  let outcome: FenceChangeOutcome = "APPLIED";
  let failure: string | null = null;
  try {
    const timeouts = { lockTimeoutMs: options.lockTimeoutMs, statementTimeoutMs: options.statementTimeoutMs };
    if (options.action === "UNFENCE") await removePlannerWriterFence(sql, timeouts);
    else if (options.action === "FENCE") await installPlannerWriterFence(sql, timeouts);
    else await recordSpringWriteMarker(sql, timeouts);
  } catch (err) {
    if (err instanceof SpringWriteMarkerRefusal) {
      outcome = "REFUSED_SPRING_WRITE_MARKER";
      failure = "SPRING_WRITE_MARKER";
    } else {
      const { sqlState, connectionLost } = describePgFailure(err);
      outcome = classifyFenceChangeFailure(sqlState, connectionLost);
      failure = sqlState ?? (connectionLost ? "CONNECTION_LOST" : "ERROR");
    }
  }

  let catalog: ReturnType<typeof assessFenceCatalog> | null = null;
  let marker: Awaited<ReturnType<typeof readSpringWriteMarker>> | null = null;
  try {
    catalog = assessFenceCatalog(await readFenceCatalog(sql));
    marker = await readSpringWriteMarker(sql);
  } catch {
    catalog = catalog ?? null;
  } finally {
    await sql.end({ timeout: 5 });
  }

  const expectedStateReached =
    options.action === "FENCE"
      ? catalog !== null && catalog.complete
      : options.action === "UNFENCE"
        ? catalog !== null && isUnfencedCatalog(catalog)
        : marker !== null && marker.markerRows > 0;
  const exitCode =
    outcome === "REFUSED_SPRING_WRITE_MARKER" ? EXIT_REFUSED : outcome === "APPLIED" && expectedStateReached ? EXIT_OK : EXIT_NOT_APPLIED;
  const report = {
    tool: "w8-fence-planner-writer",
    action: options.action,
    outcome,
    failure,
    catalog: catalog === null ? "UNREAD" : catalog.tables,
    catchUpTables: catalog === null ? "UNREAD" : catalog.catchUpTables,
    springWriteMarker: marker === null ? "UNREAD" : marker.markerRows > 0 ? "PRESENT" : "ABSENT",
    expectedStateReached,
    next: "Run verify-planner-fence: only its verdict says FENCED or NOT_FENCED.",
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
