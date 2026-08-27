/**
 * @fileoverview Main process entry point for Standalone Practice Exams API service.
 */

import { createExamsApp } from "./app.js";

async function main(): Promise<void> {
  const app = createExamsApp();

  const handleShutdown = async (signal: string): Promise<void> => {
    app.logger.info("service_shutdown_started", { signal });
    try {
      await app.close();
      app.logger.info("service_shutdown_completed", { signal });
      process.exit(0);
    } catch (error) {
      app.logger.error("service_shutdown_failed", { error, signal });
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => handleShutdown("SIGTERM"));
  process.on("SIGINT", () => handleShutdown("SIGINT"));

  try {
    const { port, host } = await app.server.listen(app.config.port);
    app.logger.info("service_started", {
      port,
      host,
      env: app.config.environment,
    });
  } catch (error) {
    app.logger.error("service_startup_failed", { error });
    process.exit(1);
  }
}

main().catch((err) => {
  process.stderr.write(`Fatal startup error in exams-api: ${String(err)}\n`);
  process.exit(1);
});
