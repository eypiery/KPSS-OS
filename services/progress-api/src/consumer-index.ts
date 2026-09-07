/**
 * @fileoverview Dedicated worker entry point for the M9.3 Wave-1 logging / smoke
 * consumer (MIGRATION_ROADMAP §M9.3, audit gap R1). Run this as its OWN process
 * — the Progress HTTP API never starts a consumer, and the relay and the
 * consumer are separate authorities / processes.
 *
 *   EVENT_BACKBONE_DATABASE_URL   (required, NO fallback) — the distinct backbone DB
 *
 * It connects ONLY to the event-backbone logical DB; the Progress business DB is
 * never opened here.
 */

import postgres from "postgres";
import { createLogger } from "@kpss/service-core";
import { runEventBackboneMigrations } from "./events/backbone-migrate.js";
import { resolveBackboneUrl } from "./events/relay-config.js";
import { LoggingSmokeConsumer, runConsumerLoop, DEFAULT_SMOKE_CONSUMER_NAME } from "./events/logging-consumer.js";

async function main(): Promise<void> {
  const logger = createLogger("kpss-progress-consumer");
  const backboneUrl = resolveBackboneUrl(); // throws (fail closed) if EVENT_BACKBONE_DATABASE_URL is missing

  const backboneSql = postgres(backboneUrl, { max: 2, prepare: false, connect_timeout: 10 });
  await runEventBackboneMigrations(backboneSql);

  const consumer = new LoggingSmokeConsumer(backboneSql, { logger });
  const controller = new AbortController();

  const shutdown = (signal: string) => {
    logger.info("consumer_shutting_down", { signal });
    controller.abort();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  logger.info("consumer_started", { consumer: DEFAULT_SMOKE_CONSUMER_NAME });
  const totals = await runConsumerLoop(consumer, { signal: controller.signal });

  logger.info("consumer_stopped", { ...totals });
  await backboneSql.end({ timeout: 3 });
  process.exit(0);
}

main().catch((err) => {
  console.error("[progress-consumer] fatal:", err);
  process.exit(1);
});
