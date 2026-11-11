/**
 * @fileoverview W4-T — the operator CLI of the LearnerHome `RebuildProjection` workflow (PLATFORM_ARCHITECTURE §J15:
 * "status-visible, cancellable before cutover, resumable"). Run it as its OWN short-lived process next to the worker:
 *
 *   npm run rebuild -w @kpss/read-api -- start     # init v_next (idempotent) and run it to the switch, a pause or a failed source
 *   npm run rebuild -w @kpss/read-api -- resume    # continue the open rebuild (re-validates one PAUSED by a validation failure)
 *   npm run rebuild -w @kpss/read-api -- accept-failures  # accept the currently FAILED learners (never retried) and continue
 *   npm run rebuild -w @kpss/read-api -- status    # the open (else latest) rebuild: state, per-source progress, validation
 *   npm run rebuild -w @kpss/read-api -- stats     # aggregate stream stats of the active and the building version
 *   npm run rebuild -w @kpss/read-api -- cancel    # abandon the open rebuild before its switch (purges v_next)
 *   npm run rebuild -w @kpss/read-api -- retire    # after a confirmed switch: purge v_old (no write to it can commit any more)
 *
 * Configuration is the worker's (fail closed, no fallbacks — config.ts): the L4 and backbone URLs and every owner destination
 * (the rebuild reads the owners' snapshots exactly as the bootstrap does). It NEVER migrates (W4-T decision T8): it runs next
 * to the live worker, so like the read server it only checks read-only that the schema exists and refuses (exit 2) otherwise —
 * the worker or `db:migrate` own the DDL. Output is one JSON line of states, versions and counts only. Exit code (decision
 * T12): 0 done / nothing to do, 2 refused, 3 paused for the operator, 4 a source failed (resume retries it), 5 stopped before
 * the switch (SIGINT / SIGTERM, or superseded — resume continues), 6 another process is already running this rebuild (single
 * runner: the status carries `runRefused: "RUN_IN_PROGRESS"`, nothing was done), 1 fatal. SIGINT / SIGTERM stop a running
 * step between learners.
 */

import {
  resolveAnalyticsSourceConfig,
  resolveExamsSourceConfig,
  resolvePlannerSourceConfig,
  resolvePlatformSourceConfig,
  resolveProgressSourceConfig,
  resolveReadApiConfig,
} from "./config.js";
import { missingRebuildSchemaRelations } from "./db/migrate.js";
import { rebuildExitCode, REBUILD_EXIT_CODES } from "./rebuild/projection-rebuild.js";
import { createReadApiRuntime } from "./runtime/composition.js";

const COMMANDS = ["start", "resume", "accept-failures", "status", "stats", "cancel", "retire"] as const;
type Command = (typeof COMMANDS)[number];

function print(event: string, fields: Record<string, unknown>): void {
  console.log(JSON.stringify({ ts: new Date().toISOString(), service: "kpss-read-api-rebuild", event, ...fields }));
}

/** A message is printed only with any URL credentials removed (a config error may echo a connection string). */
function redacted(message: string): string {
  return message.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]*@/gi, "$1***@");
}

async function main(): Promise<number> {
  const command = process.argv[2];
  if (!COMMANDS.includes(command as Command)) {
    print("usage", { commands: COMMANDS });
    return REBUILD_EXIT_CODES.REFUSED;
  }
  const { readApiDatabaseUrl, eventBackboneDatabaseUrl } = resolveReadApiConfig();
  const runtime = createReadApiRuntime({
    readApiDatabaseUrl,
    eventBackboneDatabaseUrl,
    platform: resolvePlatformSourceConfig(),
    progress: resolveProgressSourceConfig(),
    planner: resolvePlannerSourceConfig(),
    exams: resolveExamsSourceConfig(),
    analytics: resolveAnalyticsSourceConfig(),
  });
  const controller = new AbortController();
  const stop = (signal: string) => {
    if (controller.signal.aborted) process.exit(1);
    print("rebuild_stopping", { signal });
    controller.abort();
  };
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("SIGINT", () => stop("SIGINT"));

  try {
    // read-only: no DDL, no catalog lock beside the live worker
    const missing = await missingRebuildSchemaRelations(runtime.l4);
    if (missing.length > 0) {
      print("rebuild_refused", { reason: "SCHEMA_NOT_MIGRATED", missing });
      return REBUILD_EXIT_CODES.REFUSED;
    }
    const { rebuild } = runtime;
    switch (command as Command) {
      case "start": {
        const started = await rebuild.start();
        print("rebuild_start", { outcome: started.outcome, status: started.status });
        if (started.outcome === "RETIRE_PENDING") return REBUILD_EXIT_CODES.REFUSED;
        const status = await rebuild.run({ signal: controller.signal });
        print("rebuild_run", { status });
        return rebuildExitCode(status, controller.signal.aborted);
      }
      case "resume": {
        const status = await rebuild.run({ signal: controller.signal, resumePaused: true });
        print("rebuild_run", { status });
        return rebuildExitCode(status, controller.signal.aborted);
      }
      case "accept-failures": {
        const status = await rebuild.run({ signal: controller.signal, acceptFailures: true });
        print("rebuild_run", { status });
        return rebuildExitCode(status, controller.signal.aborted);
      }
      case "status": {
        print("rebuild_status", { status: await rebuild.status() });
        return 0;
      }
      case "stats": {
        print("rebuild_stats", { rebuild: await rebuild.stats(), projection: await runtime.projectionStats() });
        return 0;
      }
      case "cancel": {
        const cancelled = await rebuild.cancel();
        print("rebuild_cancel", { ...cancelled });
        return cancelled.outcome === "CANCELLED" || cancelled.outcome === "ALREADY_CANCELLED" ? REBUILD_EXIT_CODES.DONE : REBUILD_EXIT_CODES.REFUSED;
      }
      case "retire": {
        const retired = await rebuild.retire();
        print("rebuild_retire", { ...retired });
        return retired.outcome === "RETIRED" || retired.outcome === "ALREADY_RETIRED" ? REBUILD_EXIT_CODES.DONE : REBUILD_EXIT_CODES.REFUSED;
      }
    }
    return REBUILD_EXIT_CODES.REFUSED;
  } finally {
    await runtime.close();
  }
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error("[read-api-rebuild] fatal:", error instanceof Error ? `${error.name}: ${redacted(error.message)}` : "NonError");
    process.exit(1);
  },
);
