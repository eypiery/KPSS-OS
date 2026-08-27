/**
 * @fileoverview Main entry point for standalone Content Service.
 */

import { createContentApp } from "./app.js";

async function main(): Promise<void> {
  const app = createContentApp();

  await app.server.listen(app.config.port, app.config.host);

  app.logger.info("service_started", {
    env: app.config.environment,
    port: app.config.port,
    host: app.config.host,
  });

  const shutdown = async (signal: string): Promise<void> => {
    app.logger.info("service_shutting_down", { signal });
    try {
      await app.close();
      app.logger.info("service_stopped");
      process.exit(0);
    } catch (err) {
      app.logger.error("service_shutdown_error", { error: (err as Error).message });
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((err) => {
  console.error("Fatal error during Content Service startup:", err);
  process.exit(1);
});
