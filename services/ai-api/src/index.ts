/**
 * @fileoverview Main entry point for standalone AI API server execution.
 */

import { createAiApp } from "./app.js";

async function bootstrap() {
  const app = createAiApp();

  const shutdown = async (signal: string) => {
    app.logger.info("ai_api_shutting_down", { signal });
    await app.close();
    process.exit(0);
  };

  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));

  try {
    const { port, host } = await app.server.listen(app.config.port);
    // W10-A2 owns the retrieval poll lifecycle (W10-D decision 5): start once listening (a no-op when retrieval is off);
    // `app.close()` stops it.
    app.retrieval.start();
    app.logger.info("ai_api_ready", {
      port,
      host,
      environment: app.config.environment,
      fakeAi: app.config.fakeAiEnabled,
    });
  } catch (err) {
    app.logger.error("ai_api_bootstrap_failed", err);
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== "test") {
  void bootstrap();
}
