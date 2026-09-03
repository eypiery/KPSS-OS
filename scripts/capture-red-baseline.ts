/**
 * @fileoverview Bounded RED baseline capture runner (W0-C6 Part 5).
 *
 * Produces the CANONICAL ARTIFACT FORMAT for a pre-migration error/latency
 * baseline, using the accepted `@kpss/service-core` RED registry. It fires a
 * small, fixed, unauthenticated request set at in-process service apps and
 * writes a deterministic JSON artifact.
 *
 * ┌─────────────────────────────────────────────────────────────────────────┐
 * │  THIS IS NOT A PRODUCTION SLO BASELINE.                                   │
 * │  The timings here are hermetic, single-node, cold-JIT, loopback numbers.  │
 * │  The artifact is marked `provenance: "hermetic-in-process"` so it can     │
 * │  never be mistaken for §O36 SLO evidence.                                 │
 * │  For a real baseline see docs/observability/RED_BASELINE.md.              │
 * └─────────────────────────────────────────────────────────────────────────┘
 *
 * Usage:  npm run red:baseline           (writes ./red-baseline-<ISO>.json)
 */

import { mkdir, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { RedMetricsRegistry } from "@kpss/service-core";
import { createContentApp } from "../services/content-api/src/app.js";
import { createGameApp } from "../services/game-api/src/app.js";

interface BaselineArtifact {
  formatVersion: "1.0.0";
  provenance: "hermetic-in-process";
  NOT_A_PRODUCTION_SLO_BASELINE: true;
  capturedAt: string;
  node: string;
  /** Services actually exercised by THIS runner (creds-free, in-process). */
  coverage: string[];
  /** The full current fleet that a real baseline must cover (see RED_BASELINE.md). */
  fullFleetRequired: string[];
  requestPlan: { service: string; method: string; path: string; count: number }[];
  snapshot: unknown;
}

const CONTENT_SERVICE = "kpss-content-api";
const GAME_SERVICE = "kpss-game-api";

const FULL_FLEET = [
  "progress-api",
  "planner-api",
  "exams-api",
  "settings-api",
  "analytics-api",
  "social-api",
  "ai-api",
  "content-api",
  "game-api",
  "core-bff (representative Next route: /api/ai-coach/ask)",
];

async function fire(baseUrl: string, path: string, count: number, method = "GET"): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    try {
      await fetch(`${baseUrl}${path}`, { method });
    } catch {
      // a connection error is itself a RED observation on the client side; the
      // server-side registry only records what the server saw.
    }
  }
}

async function main(): Promise<void> {
  const registry = new RedMetricsRegistry();

  const content = createContentApp({
    config: { port: 0, environment: "test", serviceName: CONTENT_SERVICE },
    metricsRegistry: registry,
  });
  const game = createGameApp({
    config: { port: 0, environment: "test", serviceName: GAME_SERVICE },
    metricsRegistry: registry,
  });

  const { port: contentPort } = await content.server.listen(0);
  const { port: gamePort } = await game.server.listen(0);
  const contentUrl = `http://127.0.0.1:${contentPort}`;
  const gameUrl = `http://127.0.0.1:${gamePort}`;

  const requestPlan: BaselineArtifact["requestPlan"] = [
    { service: CONTENT_SERVICE, method: "GET", path: "/health/live", count: 20 },
    { service: CONTENT_SERVICE, method: "GET", path: "/v1/content/version", count: 20 },
    { service: CONTENT_SERVICE, method: "GET", path: "/v1/content/catalog", count: 20 },
    { service: CONTENT_SERVICE, method: "GET", path: "/v1/subjects", count: 20 },
    { service: CONTENT_SERVICE, method: "GET", path: "/v1/topics/:slug", count: 20 }, // 4xx path
    { service: GAME_SERVICE, method: "GET", path: "/health/live", count: 20 },
    { service: GAME_SERVICE, method: "GET", path: "/v1/meta", count: 20 },
    { service: GAME_SERVICE, method: "GET", path: "/v1/sessions/:id", count: 20 }, // 401 path
  ];

  const started = performance.now();
  await fire(contentUrl, "/health/live", 20);
  await fire(contentUrl, "/v1/content/version", 20);
  await fire(contentUrl, "/v1/content/catalog", 20);
  await fire(contentUrl, "/v1/subjects", 20);
  await fire(contentUrl, "/v1/topics/baseline-probe-slug", 20);
  await fire(gameUrl, "/health/live", 20);
  await fire(gameUrl, "/v1/meta", 20);
  await fire(gameUrl, "/v1/sessions/00000000-0000-4000-8000-000000000000", 20);
  const elapsedMs = performance.now() - started;

  await content.close();
  await game.close();

  const artifact: BaselineArtifact = {
    formatVersion: "1.0.0",
    provenance: "hermetic-in-process",
    NOT_A_PRODUCTION_SLO_BASELINE: true,
    capturedAt: new Date().toISOString(),
    node: process.version,
    coverage: [CONTENT_SERVICE, GAME_SERVICE],
    fullFleetRequired: FULL_FLEET,
    requestPlan,
    snapshot: registry.getSnapshot(),
  };

  await mkdir("baseline", { recursive: true });
  const file = `baseline/red-baseline-${artifact.capturedAt.replace(/[:.]/g, "-")}.json`;
  await writeFile(file, JSON.stringify(artifact, null, 2), "utf8");

  console.log(`[red-baseline] wrote ${file} (${elapsedMs.toFixed(0)}ms of hermetic traffic)`);
  console.log("[red-baseline] provenance = hermetic-in-process — NOT a production SLO baseline.");
  console.log("[red-baseline] For a real pre-migration baseline see docs/observability/RED_BASELINE.md.");
}

main().catch((err) => {
  console.error("[red-baseline] failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
