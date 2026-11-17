/**
 * @fileoverview Main entry point for standalone Content Service.
 *
 * W6-E (WAVE6_EXECUTION_BRIEF §4 W6-E): {@link startContentApi} is the one real wiring — config → generation resolver →
 * `createContentApp({ config, logger, generations: resolver })` → listen. It is exported for the W6-X0 driver (its own
 * child process, which assigns `process.env` and calls `startContentApi(process.env)`); this module calls it only when
 * it runs as the entry module.
 *
 * A missing generations root, pointer or a generation that fails verification never stops the process from listening:
 * the resolver then serves nothing and readiness answers 503 (never an empty catalog).
 *
 * The serving process opens no database connection and reads no database, Supabase or platform variable
 * (`__tests__/content-api-no-db-fence.test.ts`); `hooks.beforeListen` is a test seam that adds no import here.
 */

import { realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLogger } from "@kpss/service-core";
import { createContentApp, type ContentAppInstance, type ContentAppOptions } from "./app.js";
import { loadConfig } from "./config.js";
import type { ContentAppGenerationOptions } from "./delivery/generation-store.js";
import { createGenerationResolver } from "./delivery/generation-resolver.js";

export interface StartContentApiHooks {
  /** Test seam only (production passes none): runs after the app is built, before it listens. */
  beforeListen?: (app: ContentAppInstance) => void;
}

export interface RunningContentApi {
  baseUrl: string;
  close(): Promise<void>;
}

function urlHost(host: string): string {
  if (host === "0.0.0.0" || host === "") return "127.0.0.1";
  if (host === "::") return "[::1]";
  return host.includes(":") ? `[${host}]` : host;
}

/**
 * Starts content-api from `process.env`. `env` must BE `process.env`: `config.ts` reads `process.env` literally (boundary
 * pin), so passing any other object would be silently ignored — it is refused instead.
 */
export async function startContentApi(env: NodeJS.ProcessEnv, hooks?: StartContentApiHooks): Promise<RunningContentApi> {
  if (env !== process.env) {
    throw new TypeError("startContentApi reads its configuration from process.env only; assign process.env and pass it");
  }
  const config = loadConfig();
  const logger = createLogger(config.serviceName, { env: config.environment });
  const resolver = createGenerationResolver({
    root: config.contentGenerationsDir,
    pollMs: config.contentGenerationPollMs,
    logger,
  });
  await resolver.start();

  let app: ContentAppInstance;
  try {
    const options: ContentAppOptions & ContentAppGenerationOptions = { config, logger, generations: resolver };
    app = createContentApp(options);
    hooks?.beforeListen?.(app);
  } catch (err) {
    resolver.stop();
    throw err;
  }

  let listening: { port: number; host: string };
  try {
    listening = await app.server.listen(config.port, config.host);
  } catch (err) {
    resolver.stop();
    throw err;
  }

  let closed: Promise<void> | null = null;
  return {
    baseUrl: `http://${urlHost(listening.host)}:${listening.port}`,
    close: () => {
      closed ??= (async () => {
        resolver.stop();
        await app.close();
      })();
      return closed;
    },
  };
}

function isEntryModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    const self = fileURLToPath(import.meta.url);
    return path.resolve(realpathSync(entry)) === path.resolve(realpathSync(self));
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const running = await startContentApi(process.env);
  const config = loadConfig();
  const logger = createLogger(config.serviceName, { env: config.environment });
  logger.info("content_api_listening", { baseUrl: running.baseUrl });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info("service_shutting_down", { signal });
    try {
      await running.close();
      logger.info("service_stopped");
      process.exit(0);
    } catch (err) {
      logger.error("service_shutdown_error", { error: (err as Error).message });
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

if (isEntryModule()) {
  main().catch((err) => {
    console.error("Fatal error during Content Service startup:", err);
    process.exit(1);
  });
}
