/**
 * @fileoverview Dedicated worker entry point for the M9.3 Progress outbox relay
 * (MIGRATION_ROADMAP §M9.3 Phase 25). Run this as its OWN process — the Progress
 * HTTP API never starts a relay.
 *
 *   EVENT_BACKBONE_DATABASE_URL   (required, no fallback) — the distinct backbone DB
 *   PROGRESS_DATABASE_URL         (or TEST_PROGRESS_DATABASE_URL) — the source DB
 */

import postgres from "postgres";
import { createLogger } from "@kpss/service-core";
import { runProgressMigrations } from "./db/migrate.js";
import { runEventBackboneMigrations } from "./events/backbone-migrate.js";
import { PostgresEventBackbone } from "./events/postgres-event-backbone.js";
import { resolveRelayConfig, resolveSourceSqlSafety } from "./events/relay-config.js";
import { runRelayLoop } from "./events/relay-runner.js";
import { getOutboxLag } from "./events/progress-outbox-store.js";

async function main(): Promise<void> {
  const logger = createLogger("kpss-progress-relay");
  const progressUrl = process.env.PROGRESS_DATABASE_URL ?? process.env.TEST_PROGRESS_DATABASE_URL;
  const config = resolveRelayConfig(progressUrl); // throws (fail closed) if EVENT_BACKBONE_DATABASE_URL is missing

  const progressSql = postgres(config.progressDatabaseUrl, { max: 4, prepare: false, connect_timeout: 10 });
  const backboneSql = postgres(config.eventBackboneDatabaseUrl, { max: 4, prepare: false, connect_timeout: 10 });

  await runProgressMigrations(progressSql);
  await runEventBackboneMigrations(backboneSql);

  const backbone = new PostgresEventBackbone(backboneSql);
  const controller = new AbortController();

  const shutdown = (signal: string) => {
    logger.info("relay_shutting_down", { signal });
    controller.abort();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  const lagTimer = setInterval(() => {
    void getOutboxLag(progressSql)
      .then((lag) => logger.info("relay_lag", { ...lag }))
      .catch((err) => logger.warn("relay_lag_error", { error: (err as Error).message }));
  }, 30_000);
  lagTimer.unref?.();

  const publishTimeoutMs = process.env.RELAY_PUBLISH_TIMEOUT_MS
    ? Number.parseInt(process.env.RELAY_PUBLISH_TIMEOUT_MS, 10)
    : undefined;
  // FINDING-M93-02 — finite source-SQL worker-safety limits (no business fallback).
  const { sourceStatementTimeoutMs, sourceLockTimeoutMs } = resolveSourceSqlSafety();

  logger.info("relay_started", {
    publishTimeoutMs: publishTimeoutMs ?? "default",
    sourceStatementTimeoutMs,
    sourceLockTimeoutMs,
  });
  const summary = await runRelayLoop(progressSql, backbone, {
    signal: controller.signal,
    logger,
    publishTimeoutMs,
    sourceStatementTimeoutMs,
    sourceLockTimeoutMs,
  });
  clearInterval(lagTimer);

  logger.info("relay_stopped", { ...summary });
  await Promise.allSettled([progressSql.end({ timeout: 3 }), backboneSql.end({ timeout: 3 })]);
  process.exit(0);
}

main().catch((err) => {
  console.error("[progress-relay] fatal:", err);
  process.exit(1);
});
