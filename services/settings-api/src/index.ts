/**
 * @fileoverview Main entry point for Standalone Settings API Service.
 */

import { createSettingsApp } from "./app.js";

async function main(): Promise<void> {
  const app = createSettingsApp();
  const { port } = await app.server.listen(app.config.port);
  console.log(`[settings-api] Service started on port ${port} in ${app.config.environment} mode`);
}

main().catch((err) => {
  console.error("[settings-api] Failed to start:", err);
  process.exit(1);
});
