/**
 * @fileoverview Dedicated worker entry point for the W4-L Planner outbox relay
 * (docs/architecture/W4L_PLANNER_SOURCE.md §3; mirrors the Progress
 * `src/relay-index.ts`). Run this as its OWN process (`npm run relay -w
 * @kpss/planner-api`) — the Planner HTTP API never starts a relay.
 *
 *   EVENT_BACKBONE_DATABASE_URL   (required, no fallback) — the distinct, shared backbone DB
 *   PLANNER_DATABASE_URL          (or TEST_PLANNER_DATABASE_URL) — the source DB
 *
 * W8-T (WAVE8_EXECUTION_BRIEF T5) — the SECOND, off-by-default relay target: the two Planner facts into the platform
 * event backbone. Its two variables are read only by `events/platform-relay-config.ts`; disabled (the default) → no
 * platform connection is ever opened and only the Node relay runs, exactly as before.
 */

import postgres from "postgres";
import { createLogger } from "@kpss/service-core";
import { runPlannerMigrations } from "./db/migrate.js";
import { runEventBackboneMigrations } from "./events/backbone-migrate.js";
import { PostgresEventBackbone } from "./events/postgres-event-backbone.js";
import { resolveRelayConfig, resolveSourceSqlSafety } from "./events/relay-config.js";
import { runRelayLoop } from "./events/relay-runner.js";
import { getOutboxLag } from "./events/planner-outbox-store.js";
import { resolvePlatformRelayConfig } from "./events/platform-relay-config.js";
import { runPlatformRelayIfEnabled } from "./events/platform-outbox-relay.js";

async function main(): Promise<void> {
  const logger = createLogger("kpss-planner-relay");
  const plannerUrl = process.env.PLANNER_DATABASE_URL ?? process.env.TEST_PLANNER_DATABASE_URL;
  const config = resolveRelayConfig(plannerUrl); // throws (fail closed) if EVENT_BACKBONE_DATABASE_URL is missing
  // W8-T — resolved BEFORE any connection opens: a malformed enable flag or URL fails the worker closed.
  const platformConfig = resolvePlatformRelayConfig(config.plannerDatabaseUrl, config.eventBackboneDatabaseUrl);

  const plannerSql = postgres(config.plannerDatabaseUrl, { max: 4, prepare: false, connect_timeout: 10, onnotice: () => {} });
  const backboneSql = postgres(config.eventBackboneDatabaseUrl, { max: 4, prepare: false, connect_timeout: 10 });

  await runPlannerMigrations(plannerSql);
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
    void getOutboxLag(plannerSql)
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
    platformRelayEnabled: platformConfig.enabled,
  });
  // W8-T — the platform relay (null at once when disabled). A failure of it stops the whole worker (fail closed).
  const platformRun = runPlatformRelayIfEnabled(platformConfig, {
    plannerSql,
    connect: (url) => postgres(url, { max: 2, prepare: false, connect_timeout: 10, onnotice: () => {} }),
    signal: controller.signal,
    logger,
    loop: { statementTimeoutMs: sourceStatementTimeoutMs, lockTimeoutMs: sourceLockTimeoutMs },
  }).catch((err: unknown) => {
    controller.abort();
    throw err;
  });
  const [nodeRun, platformResult] = await Promise.allSettled([
    runRelayLoop(plannerSql, backbone, {
      signal: controller.signal,
      logger,
      publishTimeoutMs,
      sourceStatementTimeoutMs,
      sourceLockTimeoutMs,
    }).catch((err: unknown) => {
      controller.abort();
      throw err;
    }),
    platformRun,
  ]);
  clearInterval(lagTimer);

  await Promise.allSettled([plannerSql.end({ timeout: 3 }), backboneSql.end({ timeout: 3 })]);
  if (nodeRun.status === "rejected") throw nodeRun.reason;
  if (platformResult.status === "rejected") throw platformResult.reason;
  logger.info("relay_stopped", { ...nodeRun.value, platform: platformResult.value ?? "disabled" });
  process.exit(0);
}

main().catch((err) => {
  console.error("[planner-relay] fatal:", err);
  process.exit(1);
});
