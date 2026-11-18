/**
 * W10-E (WAVE10_EXECUTION_BRIEF §4 "W10-E", "Bite") — a PLANTED AI dependency for one owner app.
 *
 * `plantAiCaller(server)` adds a middleware to an owner's service-core `HttpServer` that, before the owner's handler runs,
 * calls the AI service at `process.env.AI_API_BASE_URL` (the variable Core's AI client reads) and waits for it — exactly
 * the regression the outage-isolation test exists to catch: an owner flow that synchronously depends on AI. Against the
 * blackhole that call never answers, so the flow must show up in BOTH detectors of the harness: the blackhole records a
 * connection, and the flow misses its deadline.
 *
 * Fail closed: an unset or empty `AI_API_BASE_URL` makes the planted handler throw (the owner answers 500), never pass
 * silently. The AI call is bounded by `aiCallTimeoutMs`, after which the owner's handler runs, so a test can drain the
 * server cleanly (`settled()`).
 *
 * Test support only. It may be imported by `src/test/w10-ai-outage-isolation.test.ts` and nothing else (that test pins it).
 */

import type { HttpServer } from "@kpss/service-core";

/** The coach route of the W10 transport (D-W10-5); any path would do, the blackhole never answers. */
const PLANTED_AI_PATH = "/v1/internal/ai/coach/ask";

export interface PlantedAiCaller {
  /** AI calls the planted handler has started. */
  attempts(): number;
  /** Resolves once every started AI call has ended (timed out or failed). */
  settled(): Promise<void>;
}

export interface PlantAiCallerOptions {
  /** Upper bound of one planted AI call; the owner's handler runs after it. */
  readonly aiCallTimeoutMs: number;
}

export function plantAiCaller(server: HttpServer, options: PlantAiCallerOptions): PlantedAiCaller {
  if (!Number.isInteger(options.aiCallTimeoutMs) || options.aiCallTimeoutMs <= 0) {
    throw new Error("plantAiCaller: aiCallTimeoutMs must be a positive integer");
  }
  let attempts = 0;
  const inFlight = new Set<Promise<void>>();

  server.use(async (_ctx, next) => {
    const base = process.env.AI_API_BASE_URL;
    if (!base || base.trim().length === 0) {
      throw new Error("planted AI caller: AI_API_BASE_URL is not set");
    }
    attempts += 1;
    const call = fetch(`${base.replace(/\/$/, "")}${PLANTED_AI_PATH}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ planted: true }),
      signal: AbortSignal.timeout(options.aiCallTimeoutMs),
    }).then(
      async (res) => {
        await res.arrayBuffer().catch(() => undefined);
      },
      () => undefined,
    );
    inFlight.add(call);
    try {
      await call;
    } finally {
      inFlight.delete(call);
    }
    await next();
  });

  return {
    attempts: () => attempts,
    settled: async () => {
      await Promise.all([...inFlight]);
    },
  };
}
