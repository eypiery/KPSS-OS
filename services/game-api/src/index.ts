/**
 * @fileoverview Main entry point for standalone Game API server execution.
 */

import { createGameApp } from "./app.js";

async function bootstrap() {
  const app = createGameApp();

  app.server.registerGracefulShutdown();

  try {
    const { port, host } = await app.server.listen(app.config.port);
    app.logger.info("game_api_ready", { port, host, environment: app.config.environment });
  } catch (err) {
    app.logger.error("game_api_bootstrap_failed", err);
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== "test") {
  void bootstrap();
}
