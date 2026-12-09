/**
 * @fileoverview W11-R — dedicated worker entry point for the game-api → `platform_event_backbone` relay
 * (`npm run relay`; WAVE11_EXECUTION_BRIEF §4 W11-R, §3.6). Run as its OWN process: the Game HTTP API never starts it.
 *
 * OFF BY DEFAULT: without `GAME_PLATFORM_RELAY_ENABLED=1` it logs and exits 0 without opening any database connection.
 * Enabled, it requires the Game database (`config.ts`, fail closed) and the backbone URL (`events/platform-relay-config.ts`,
 * the only reader of that variable in game-api). No compose service starts it.
 */

import postgres from "postgres";
import { createLogger } from "@kpss/service-core";
import { loadConfig } from "./config.js";
import { createGameDbClient } from "./db/client.js";
import { resolveGamePlatformRelayConfig } from "./events/platform-relay-config.js";
import { runGameRelayIfEnabled } from "./events/game-outbox-relay.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(`${config.serviceName}-relay`, { env: config.environment });
  // Resolved BEFORE any connection opens: a malformed flag or URL fails the worker closed.
  const relayConfig = resolveGamePlatformRelayConfig(config.databaseUrl);
  if (!relayConfig.enabled) {
    logger.info("game_relay_disabled", { flag: "GAME_PLATFORM_RELAY_ENABLED" });
    return;
  }
  if (!config.databaseUrl) {
    throw new Error("game relay: the Game database URL is required when the relay is enabled");
  }

  const controller = new AbortController();
  const shutdown = (signal: string) => {
    logger.info("game_relay_shutting_down", { signal });
    controller.abort();
  };
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));

  let gameSql: postgres.Sql | undefined;
  try {
    const summary = await runGameRelayIfEnabled(relayConfig, {
      getGameSql: () => {
        gameSql = createGameDbClient(config.databaseUrl!, { max: 2 });
        return gameSql;
      },
      connect: (url) => postgres(url, { max: 2, prepare: false, connect_timeout: 10, onnotice: () => undefined }),
      signal: controller.signal,
      logger,
    });
    logger.info("game_relay_stopped", { ...(summary ?? {}) });
  } finally {
    await gameSql?.end({ timeout: 3 });
  }
}

if (process.env.NODE_ENV !== "test") {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("[game-relay] fatal:", err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
