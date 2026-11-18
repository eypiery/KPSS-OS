/**
 * @fileoverview Entry point for the standalone Notifications API server (W11-N): health + meta only. It never starts
 * the delivery worker (that is `worker/worker-index.ts`, off by default).
 */

import { createNotificationsApp } from "./app.js";
import { loadConfig } from "./config.js";

async function bootstrap() {
  const app = createNotificationsApp({ config: loadConfig() });

  const shutdown = async (signal: string) => {
    app.logger.info("notifications_api_shutting_down", { signal });
    await app.close();
    process.exit(0);
  };

  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));

  try {
    const { port, host } = await app.server.listen(app.config.port);
    app.logger.info("notifications_api_ready", { port, host, environment: app.config.environment });
  } catch (err) {
    app.logger.error("notifications_api_bootstrap_failed", err);
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== "test") {
  void bootstrap();
}
