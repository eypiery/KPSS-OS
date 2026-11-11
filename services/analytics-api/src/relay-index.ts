/**
 * @fileoverview Dedicated worker entry point for the W4-N Analytics outbox relay
 * (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2; mirrors the Progress
 * `src/relay-index.ts`). Run this as its OWN process (`npm run relay -w
 * @kpss/analytics-api`) — the Analytics HTTP API never starts a relay.
 *
 *   EVENT_BACKBONE_DATABASE_URL   (required, no fallback) — the distinct, shared backbone DB
 *   ANALYTICS_DATABASE_URL          (or TEST_ANALYTICS_DATABASE_URL) — the source DB
 */

import postgres from "postgres";
import { createLogger } from "@kpss/service-core";
import { runAnalyticsMigrations } from "./db/migrate.js";
import { runEventBackboneMigrations } from "./events/backbone-migrate.js";
import { PostgresEventBackbone } from "./events/postgres-event-backbone.js";
import { resolveRelayConfig, resolveSourceSqlSafety } from "./events/relay-config.js";
import { runRelayLoop } from "./events/relay-runner.js";
import { getOutboxLag } from "./events/analytics-outbox-store.js";

async function main(): Promise<void> {
  const logger = createLogger("kpss-analytics-relay");
  const analyticsUrl = process.env.ANALYTICS_DATABASE_URL ?? process.env.TEST_ANALYTICS_DATABASE_URL;
  const config = resolveRelayConfig(analyticsUrl); // throws (fail closed) if EVENT_BACKBONE_DATABASE_URL is missing

  const analyticsSql = postgres(config.analyticsDatabaseUrl, { max: 4, prepare: false, connect_timeout: 10, onnotice: () => {} });
  const backboneSql = postgres(config.eventBackboneDatabaseUrl, { max: 4, prepare: false, connect_timeout: 10 });

  await runAnalyticsMigrations(analyticsSql);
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
    void getOutboxLag(analyticsSql)
      .then((lag) => logger.info("relay_lag", { ...lag }))
      .catch((err) => logger.warn("relay_lag_error", { error: (err as Error).message }));
  }, 30_000);
  lagTimer.unref?.();

  const publishTimeoutMs = process.env.RELAY_PUBLISH_TIMEOUT_MS
    ? Number.parseInt(process.env.RELAY_PUBLISH_TIMEOUT_MS, 10)
    : undefined;
  // Finite source-SQL worker-safety limits (no business fallback).
  const { sourceStatementTimeoutMs, sourceLockTimeoutMs } = resolveSourceSqlSafety();

  logger.info("relay_started", {
    publishTimeoutMs: publishTimeoutMs ?? "default",
    sourceStatementTimeoutMs,
    sourceLockTimeoutMs,
  });
  const summary = await runRelayLoop(analyticsSql, backbone, {
    signal: controller.signal,
    logger,
    publishTimeoutMs,
    sourceStatementTimeoutMs,
    sourceLockTimeoutMs,
  });
  clearInterval(lagTimer);

  logger.info("relay_stopped", { ...summary });
  await Promise.allSettled([analyticsSql.end({ timeout: 3 }), backboneSql.end({ timeout: 3 })]);
  process.exit(0);
}

main().catch((err) => {
  console.error("[analytics-relay] fatal:", err);
  process.exit(1);
});
