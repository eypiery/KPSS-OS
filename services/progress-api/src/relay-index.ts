/**
 * @fileoverview Dedicated worker entry point for the M9.3 Progress outbox relay
 * (MIGRATION_ROADMAP §M9.3 Phase 25). Run this as its OWN process — the Progress
 * HTTP API never starts a relay.
 *
 *   EVENT_BACKBONE_DATABASE_URL   (required, no fallback) — the distinct backbone DB
 *   PROGRESS_DATABASE_URL         (or TEST_PROGRESS_DATABASE_URL) — the source DB
 *
 * W7-T (WAVE7_EXECUTION_BRIEF T5) — the SECOND, off-by-default relay target: the five Learning facts into the platform
 * event backbone. Its two variables are read only by `events/platform-relay-config.ts`; disabled (the default) → no
 * platform connection is ever opened and only the Node relay runs, exactly as before.
 */

import postgres from "postgres";
import { createLogger } from "@kpss/service-core";
import { runProgressMigrations } from "./db/migrate.js";
import { runEventBackboneMigrations } from "./events/backbone-migrate.js";
import { PostgresEventBackbone } from "./events/postgres-event-backbone.js";
import { resolveRelayConfig, resolveSourceSqlSafety } from "./events/relay-config.js";
import { runRelayLoop } from "./events/relay-runner.js";
import { getOutboxLag } from "./events/progress-outbox-store.js";
import { resolvePlatformRelayConfig } from "./events/platform-relay-config.js";
import { runPlatformRelayIfEnabled } from "./events/platform-outbox-relay.js";

async function main(): Promise<void> {
  const logger = createLogger("kpss-progress-relay");
  const progressUrl = process.env.PROGRESS_DATABASE_URL ?? process.env.TEST_PROGRESS_DATABASE_URL;
  const config = resolveRelayConfig(progressUrl); // throws (fail closed) if EVENT_BACKBONE_DATABASE_URL is missing
  // W7-T — resolved BEFORE any connection opens: a malformed enable flag or URL fails the worker closed.
  const platformConfig = resolvePlatformRelayConfig(config.progressDatabaseUrl, config.eventBackboneDatabaseUrl);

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
    platformRelayEnabled: platformConfig.enabled,
  });
  // W7-T — the platform relay (null at once when disabled). A failure of it stops the whole worker (fail closed).
  const platformRun = runPlatformRelayIfEnabled(platformConfig, {
    progressSql,
    connect: (url) => postgres(url, { max: 2, prepare: false, connect_timeout: 10 }),
    signal: controller.signal,
    logger,
    loop: { statementTimeoutMs: sourceStatementTimeoutMs, lockTimeoutMs: sourceLockTimeoutMs },
  }).catch((err: unknown) => {
    controller.abort();
    throw err;
  });
  const [nodeRun, platformResult] = await Promise.allSettled([
    runRelayLoop(progressSql, backbone, {
      signal: controller.signal,
      logger,
      publishTimeoutMs,
      sourceStatementTimeoutMs,
      sourceLockTimeoutMs,
    }),
    platformRun,
  ]);
  clearInterval(lagTimer);

  await Promise.allSettled([progressSql.end({ timeout: 3 }), backboneSql.end({ timeout: 3 })]);
  if (nodeRun.status === "rejected") throw nodeRun.reason;
  if (platformResult.status === "rejected") throw platformResult.reason;
  logger.info("relay_stopped", { ...nodeRun.value, platform: platformResult.value ?? "disabled" });
  process.exit(0);
}

main().catch((err) => {
  console.error("[progress-relay] fatal:", err);
  process.exit(1);
});
