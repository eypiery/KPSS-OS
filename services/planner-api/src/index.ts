/**
 * @fileoverview Main entry point for Standalone Planner API Service.
 */

import { createPlannerApp } from "./app.js";

async function main(): Promise<void> {
  const app = createPlannerApp();
  const { port } = await app.server.listen(app.config.port);
  console.log(`[planner-api] Service started on port ${port} in ${app.config.environment} mode`);
}

main().catch((err) => {
  console.error("[planner-api] Failed to start:", err);
  process.exit(1);
});
