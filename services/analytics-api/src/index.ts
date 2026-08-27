/**
 * @fileoverview Standalone entry point for Analytics API service process.
 */

import { createAnalyticsApp } from "./app.js";

async function main(): Promise<void> {
  const app = createAnalyticsApp();
  const { port } = await app.server.listen(app.config.port);

  app.logger.info("service_started", {
    env: app.config.environment,
    port,
    progressApiBaseUrl: app.config.progressApiBaseUrl,
  });

  const shutdown = async (signal: string) => {
    app.logger.info("shutdown_initiated", { signal });
    try {
      await app.close();
      process.exit(0);
    } catch (err) {
      app.logger.error("shutdown_error", { error: String(err) });
      process.exit(1);
    }
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("Fatal error starting analytics-api:", err);
  process.exit(1);
});
