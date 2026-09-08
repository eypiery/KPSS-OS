/**
 * @fileoverview Dedicated worker entry point for the M9.4 Progress durable
 * work-queue pilot (MIGRATION_ROADMAP §M9.4). Run this as its OWN process — the
 * Progress HTTP API never starts a worker, and this worker is a separate
 * authority / process from the M9.3 relay and consumer.
 *
 *   PROGRESS_DATABASE_URL  (or TEST_PROGRESS_DATABASE_URL) — the Progress-owned
 *   logical DB whose work queue this worker drains. NO other DB is opened here.
 *
 * This pilot proves the reusable per-logical-DB work-queue pattern. It does NOT
 * take over the nightly Vercel cron, run any M40 / Wave-4 / M18 business
 * workflow, or transfer any authority.
 */

import postgres from "postgres";
import { createLogger } from "@kpss/service-core";
import { runProgressMigrations } from "./db/migrate.js";
import { PostgresWorkQueue } from "./work/postgres-work-queue.js";
import { runWorkerLoop, type WorkHandler } from "./work/work-runner.js";
import { getWorkQueueStats } from "./work/work-observability.js";
import { CANARY_WORK_TYPE, makeCanaryWorkHandler } from "./work/canary.js";

async function main(): Promise<void> {
  const logger = createLogger("kpss-progress-work");
  const progressUrl = process.env.PROGRESS_DATABASE_URL ?? process.env.TEST_PROGRESS_DATABASE_URL;
  if (!progressUrl || progressUrl.trim().length === 0) {
    throw new Error("work-index: PROGRESS_DATABASE_URL (or TEST_PROGRESS_DATABASE_URL) is required — no fallback.");
  }

  const sql = postgres(progressUrl, { max: 4, prepare: false, connect_timeout: 10 });
  await runProgressMigrations(sql);

  const queue = new PostgresWorkQueue(sql);
  const handlers = new Map<string, WorkHandler>([[CANARY_WORK_TYPE, makeCanaryWorkHandler(sql)]]);

  const controller = new AbortController();
  const shutdown = (signal: string) => {
    logger.info("work_shutting_down", { signal });
    controller.abort();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  const statsTimer = setInterval(() => {
    void getWorkQueueStats(sql)
      .then((stats) => logger.info("work_queue_stats", { ...stats }))
      .catch((err) => logger.warn("work_queue_stats_error", { error: (err as Error).message }));
  }, 30_000);
  statsTimer.unref?.();

  const workerId = `progress-work-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  logger.info("work_started", { workerId, handlers: [...handlers.keys()], catchUnknownWork: true });
  const summary = await runWorkerLoop(queue, handlers, {
    signal: controller.signal,
    leaseOwner: workerId,
    logger,
    // The Progress M9.4 pilot is the SOLE worker for `kpss_progress_db`'s work
    // queue and owns its complete work-type registry, so it catches an
    // unrecognized type and routes it through the durable failure → retry → DLQ
    // path (R5) — an unknown item can never stay invisibly PENDING. There is no
    // other worker group here to steal work from.
    catchUnknownWork: true,
  });
  clearInterval(statsTimer);

  logger.info("work_stopped", { ...summary });
  await sql.end({ timeout: 3 });
  process.exit(0);
}

main().catch((err) => {
  console.error("[progress-work] fatal:", err);
  process.exit(1);
});
