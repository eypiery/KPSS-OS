/**
 * @fileoverview Main entry point for standalone Social API server execution.
 */

import { createSocialApp } from "./app.js";

async function bootstrap() {
  const app = createSocialApp();

  const shutdown = async (signal: string) => {
    app.logger.info("social_api_shutting_down", { signal });
    await app.close();
    process.exit(0);
  };

  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));

  try {
    const { port, host } = await app.server.listen(app.config.port);
    app.logger.info("social_api_ready", {
      port,
      host,
      environment: app.config.environment,
    });
  } catch (err) {
    app.logger.error("social_api_bootstrap_failed", err);
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== "test") {
  void bootstrap();
}
