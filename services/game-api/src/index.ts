/**
 * @fileoverview Main entry point for standalone Game API server execution.
 */

import { createGameApp } from "./app.js";

async function bootstrap() {
  const app = createGameApp();

  const shutdown = async (signal: string) => {
    app.logger.info("game_api_shutting_down", { signal });
    await app.close();
    process.exit(0);
  };

  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));

  try {
    const { port, host } = await app.server.listen(app.config.port);
    app.logger.info("game_api_ready", {
      port,
      host,
      environment: app.config.environment,
      hasDatabase: Boolean(app.sql),
    });
  } catch (err) {
    app.logger.error("game_api_bootstrap_failed", err);
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== "test") {
  void bootstrap();
}
