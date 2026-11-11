/**
 * @fileoverview W4-K — the Read API projection worker entry point. Run it as its OWN process:
 *
 *   npm run runner -w @kpss/read-api
 *
 * Required configuration (fail closed, no fallbacks — see config.ts and the README): the L4 and backbone database
 * URLs, the platform, Progress, Planner, Exams and Analytics destinations with their pair credentials, and the shared source timeout /
 * attempt bounds (the Progress destination serves both the study-session and the review-item snapshot). The event backbone schema
 * is owned and migrated by its producers, never here.
 */

import {
  resolveAnalyticsSourceConfig,
  resolveExamsSourceConfig,
  resolvePlannerSourceConfig,
  resolvePlatformSourceConfig,
  resolveProgressSourceConfig,
  resolveReadApiConfig,
} from "./config.js";
import { runReadApiMigrations } from "./db/migrate.js";
import { createReadApiRuntime, runnerOptionsFor } from "./runtime/composition.js";
import { runProjectionLoop, type RunnerLogger } from "./runtime/projection-runner.js";

/** Grace period after the first signal; a second signal (or the deadline) forces the exit. */
const SHUTDOWN_GRACE_MS = 30_000;

function jsonLogger(service: string): RunnerLogger {
  const line = (level: string, event: string, fields?: Record<string, unknown>) =>
    console.log(JSON.stringify({ ts: new Date().toISOString(), level, service, event, ...fields }));
  return {
    info: (event, fields) => line("info", event, fields),
    warn: (event, fields) => line("warn", event, fields),
    error: (event, fields) => line("error", event, fields),
  };
}

/** A message is printed only with any URL credentials removed (a config error may echo a connection string). */
function redacted(message: string): string {
  return message.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]*@/gi, "$1***@");
}

async function main(): Promise<void> {
  const logger = jsonLogger("kpss-read-api-runner");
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

  try {
    await runReadApiMigrations(runtime.l4);
  } catch (error) {
    await runtime.close();
    throw error;
  }

  const controller = new AbortController();
  const shutdown = (signal: string) => {
    if (controller.signal.aborted) {
      logger.warn("runner_forced_exit", { signal });
      process.exit(1);
    }
    logger.info("runner_shutting_down", { signal, graceMs: SHUTDOWN_GRACE_MS });
    controller.abort();
    // the in-flight pass or bootstrap finishes (§J24 graceful drain); past the grace deadline the process exits anyway
    AbortSignal.timeout(SHUTDOWN_GRACE_MS).addEventListener("abort", () => {
      logger.warn("runner_grace_expired");
      process.exit(1);
    });
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  logger.info("runner_started");
  const summary = await runProjectionLoop(runnerOptionsFor(runtime, controller.signal, logger));
  logger.info("runner_stopped", { ...summary });
  await runtime.close();
  process.exit(0);
}

main().catch((error) => {
  console.error("[read-api-runner] fatal:", error instanceof Error ? `${error.name}: ${redacted(error.message)}` : "NonError");
  process.exit(1);
});
