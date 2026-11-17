/**
 * @fileoverview Application factory for Content Service API.
 *
 * W6-D (WAVE6_EXECUTION_BRIEF §4 W6-D): content-api serves ONLY from the generation store.
 *   - `ContentAppOptions.generations` (A's `ContentAppGenerationOptions`) is the source every route reads (W6-E's resolver
 *     in production, `staticGenerationSource` in tests). `{ generations }` passed alone is an options object, never a
 *     `Partial<ContentApiConfig>`.
 *   - Without it, the app loads the generation `CURRENT.json` names under A's `BAKED_GENERATIONS_DIR` (the one baked-path
 *     constant; never a second path computation) through A's file store, fully verified, failing closed: a defect leaves
 *     nothing servable (readiness 503, every content route 503), never an empty catalog. That load is asynchronous, so the
 *     returned server only starts listening once it has settled.
 *   - The readiness check keeps its name `catalog` and now verifies the source: generation loaded and integrity verified,
 *     with a non-empty catalog and a non-empty server-only pool.
 */

import {
  HttpServer,
  HealthCheckManager,
  createLogger,
  createRedMetricsMiddleware,
  type RedMetricsRegistry,
  type StructuredLogger,
} from "@kpss/service-core";
import { type ContentApiConfig, loadConfig } from "./config.js";
import { loadCurrentGeneration } from "./delivery/file-generation-store.js";
import type {
  ContentAppGenerationOptions,
  GenerationReadiness,
  GenerationStoreSource,
  GenerationStoreView,
} from "./delivery/generation-store.js";
import { GenerationIntegrityError } from "./delivery/integrity.js";
import {
  SECURE_GAME_POOL_LOGICAL_KEY,
  type DeliverySecureGamePoolArtifact,
} from "./delivery/model.js";
import { BAKED_GENERATIONS_DIR } from "./delivery/pointer.js";
import { registerRoutes } from "./routes/index.js";
import { servedCatalog } from "./routes/content.js";

export interface ContentAppOptions extends ContentAppGenerationOptions {
  config?: Partial<ContentApiConfig>;
  logger?: StructuredLogger;
  metricsRegistry?: RedMetricsRegistry;
}

export interface ContentAppInstance {
  server: HttpServer;
  config: ContentApiConfig;
  startTime: number;
  healthManager: HealthCheckManager;
  logger: StructuredLogger;
  /** The source every content route serves from (the option, or the baked generation). */
  generations: GenerationStoreSource;
  close: () => Promise<void>;
}

/** A one-shot file source: `settled` resolves (never rejects) once the load has succeeded or failed closed. */
export interface FileGenerationSource extends GenerationStoreSource {
  readonly settled: Promise<void>;
}

/** Readiness text of a failed load: the integrity code only (no path, key or content in a public health body). */
function loadFailureMessage(err: unknown): string {
  if (err instanceof GenerationIntegrityError) return `content generation refused (${err.code})`;
  return "content generation could not be loaded";
}

/**
 * Loads and fully verifies the generation `<root>/CURRENT.json` names, once (A's `loadCurrentGeneration`). Until it has
 * settled, and forever after a failed load, `current()` is null and readiness is not ok — nothing is served.
 */
export function loadFileGenerationSource(root: string): FileGenerationSource {
  let view: GenerationStoreView | null = null;
  let failure: string | null = null;
  const settled = loadCurrentGeneration(root).then(
    (loaded) => {
      view = loaded.view;
    },
    (err: unknown) => {
      failure = loadFailureMessage(err);
    },
  );
  return Object.freeze({
    settled,
    current: () => view,
    readiness: (): GenerationReadiness =>
      view ? { ok: true } : { ok: false, message: failure ?? "content generation is loading" },
  });
}

/** The `catalog` readiness check: the source is ready AND serves a non-empty catalog and a non-empty server-only pool. */
function generationReadiness(generations: GenerationStoreSource): GenerationReadiness {
  const readiness = generations.readiness();
  if (!readiness.ok) return { ok: false, message: readiness.message ?? "content generation is not ready" };
  const served = servedCatalog(generations);
  if (!served) return { ok: false, message: "no content generation is loaded" };
  const pool = served.view.resolve("secure_game_pool", SECURE_GAME_POOL_LOGICAL_KEY);
  const items = pool && pool.artifact.visibility === "secure" ? (pool.artifact.body as DeliverySecureGamePoolArtifact).items : [];
  const ok = served.catalog.totalTopics > 0 && served.catalog.subjects.length > 0 && items.length > 0;
  return ok ? { ok: true } : { ok: false, message: "Content catalog empty" };
}

export function createContentApp(options?: ContentAppOptions | Partial<ContentApiConfig>): ContentAppInstance {
  let customConfig: Partial<ContentApiConfig> | undefined;
  let customLogger: StructuredLogger | undefined;
  let customMetricsRegistry: RedMetricsRegistry | undefined;
  let customGenerations: GenerationStoreSource | undefined;

  if (options) {
    if ("config" in options || "logger" in options || "metricsRegistry" in options || "generations" in options) {
      const opts = options as ContentAppOptions;
      customConfig = opts.config;
      customLogger = opts.logger;
      customMetricsRegistry = opts.metricsRegistry;
      customGenerations = opts.generations;
    } else {
      customConfig = options as Partial<ContentApiConfig>;
    }
  }

  const config: ContentApiConfig = {
    ...loadConfig(),
    ...customConfig,
  };

  const startTime = Date.now();
  const logger = customLogger ?? createLogger(config.serviceName, { env: config.environment });
  const server = new HttpServer({ serviceName: config.serviceName, logger });
  const healthManager = new HealthCheckManager();

  // The served source: the option, or the baked generation (loaded once; listen waits for it to settle).
  let settled: Promise<void> | null = null;
  let generations: GenerationStoreSource;
  if (customGenerations) {
    generations = customGenerations;
  } else {
    const baked = loadFileGenerationSource(BAKED_GENERATIONS_DIR);
    settled = baked.settled;
    generations = baked;
    const listen = server.listen.bind(server);
    server.listen = async (port: number, host?: string) => {
      await baked.settled;
      return listen(port, host);
    };
  }

  // Readiness: the served generation is loaded, integrity-verified and non-empty (name kept: `catalog`).
  healthManager.registerCheck("catalog", async () => {
    if (settled) await settled;
    try {
      return generationReadiness(generations);
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  });

  // RED (Rate/Errors/Duration) instrumentation on the common HTTP request seam.
  // Uses the matched route template as the operation key — Content Delivery's
  // topic/subject slugs and content/version identifiers never enter a label.
  server.use(
    createRedMetricsMiddleware({ serviceName: config.serviceName, registry: customMetricsRegistry }),
  );

  registerRoutes(server, config, startTime, healthManager, generations);

  const close = async (): Promise<void> => {
    await server.close();
  };

  return {
    server,
    config,
    startTime,
    healthManager,
    logger,
    generations,
    close,
  };
}
