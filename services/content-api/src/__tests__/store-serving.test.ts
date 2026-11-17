import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createServiceAuthHeaders } from "@kpss/service-core";
import { createContentApp, loadFileGenerationSource, type ContentAppInstance } from "../app.js";
import { loadCurrentGeneration } from "../delivery/file-generation-store.js";
import { staticGenerationSource, type GenerationStoreView } from "../delivery/generation-store.js";
import { BAKED_GENERATIONS_DIR } from "../delivery/pointer.js";

/**
 * W6-D (WAVE6_EXECUTION_BRIEF §4 W6-D "Tests"; T1, T5, T6) — content-api serves from the generation store and fails
 * closed:
 *   - a tampered artifact → the load fails, readiness 503, and no route serves a catalog (never an empty one);
 *   - `generations.current()` null → every legacy route (and internal-game) answers 503 `no-store`, never 200;
 *   - `{ generations }` passed alone is honoured (an options object, not a `Partial<ContentApiConfig>`);
 *   - legacy-route headers (the only place they are asserted: the golden excludes headers): `/v1/content/catalog` and a
 *     `/v1/topics/:slug` answer `Cache-Control: public, max-age=60` + `x-content-generation` = the served generationId;
 *     a handler-produced legacy 404 answers `no-store`; a router-level 404 (unmatched path) carries NO `Cache-Control`
 *     (service-core dispatcher, T6 — recorded, not fixed).
 */

const CALLER_SECRET = "w6d-store-serving-synthetic-core-credential";
const TEST_CONFIG = Object.freeze({
  serviceName: "kpss-content-api-w6d",
  environment: "w6d-store-serving",
  port: 0,
  serviceAuthCallersJson: JSON.stringify({ core: CALLER_SECRET }),
});

const LEGACY_GET_PATHS = [
  "/v1/meta",
  "/v1/content/version",
  "/v1/content/catalog",
  "/v1/subjects",
  "/v1/subjects/matematik/topics",
  "/v1/topics/MAT-03-bolme-bolunebilme",
] as const;

async function listen(app: ContentAppInstance): Promise<string> {
  const { port } = await app.server.listen(0, "127.0.0.1");
  return `http://127.0.0.1:${port}`;
}

function gameRequest(base: string): Promise<Response> {
  return fetch(`${base}/v1/internal/game/question-sets`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...createServiceAuthHeaders({ callerId: "core", credential: CALLER_SECRET }) },
    body: JSON.stringify({ mode: "karisik", count: 5, runId: "w6d-store-serving" }),
  });
}

describe("W6-D store serving: fail closed", () => {
  let tmp: string;

  beforeAll(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), "w6d-store-serving-"));
  });

  afterAll(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  it("a tampered artifact: the load fails closed, readiness 503, and no route serves a catalog (never an empty one)", async () => {
    const root = path.join(tmp, "tampered");
    await cp(BAKED_GENERATIONS_DIR, root, { recursive: true });
    const artifactsDir = path.join(root, "000000", "artifacts");
    const victim = path.join(artifactsDir, (await readdir(artifactsDir)).sort()[0]!);
    const bytes = await readFile(victim);
    bytes[bytes.length - 2] = bytes[bytes.length - 2] === 0x61 ? 0x62 : 0x61; // one byte inside the canonical JSON
    await writeFile(victim, bytes);

    const source = loadFileGenerationSource(root);
    await source.settled;
    expect(source.current()).toBeNull();
    expect(source.readiness().ok).toBe(false);
    expect(source.readiness().message).toMatch(/^content generation refused \([A-Z_]+\)$/);

    const app = createContentApp({ config: { ...TEST_CONFIG }, generations: source });
    try {
      const base = await listen(app);
      const ready = await fetch(`${base}/health/ready`);
      expect(ready.status).toBe(503);
      const readyBody = (await ready.json()) as { checks?: Record<string, { status: string; message?: string }> };
      expect(readyBody.checks?.catalog?.status).not.toBe("ok");
      for (const p of LEGACY_GET_PATHS) {
        const res = await fetch(`${base}${p}`);
        expect(res.status, p).toBe(503);
        expect(res.headers.get("cache-control"), p).toBe("no-store");
        const text = await res.text();
        expect(text, p).not.toMatch(/"subjects"|"totalTopics"|"sections"/);
      }
    } finally {
      await app.close();
    }
  });

  it("a missing generations root: nothing is servable, readiness 503 (POINTER_MISSING)", async () => {
    const source = loadFileGenerationSource(path.join(tmp, "does-not-exist"));
    await source.settled;
    expect(source.current()).toBeNull();
    expect(source.readiness()).toEqual({ ok: false, message: "content generation refused (POINTER_MISSING)" });
  });

  it("current() null: every legacy route and internal-game answer 503 no-store (never 200); readiness 503", async () => {
    const app = createContentApp({ config: { ...TEST_CONFIG }, generations: staticGenerationSource(null) });
    try {
      const base = await listen(app);
      for (const p of LEGACY_GET_PATHS) {
        const res = await fetch(`${base}${p}`);
        expect(res.status, p).toBe(503);
        expect(res.headers.get("cache-control"), p).toBe("no-store");
        const body = (await res.json()) as { success?: boolean; error?: { code?: string; statusCode?: number } };
        expect(body.error?.code, p).toBe("SERVICE_UNAVAILABLE");
        expect(body.error?.statusCode, p).toBe(503);
      }
      const game = await gameRequest(base);
      expect(game.status).toBe(503);
      expect(game.headers.get("cache-control")).toBe("no-store");
      expect((await fetch(`${base}/health/ready`)).status).toBe(503);
    } finally {
      await app.close();
    }
  });

  it("{ generations } passed alone is honoured (an options object, never read as config)", async () => {
    const unavailable = createContentApp({ generations: staticGenerationSource(null) });
    try {
      const base = await listen(unavailable);
      // had it been misread as a Partial<ContentApiConfig>, the baked generation would have served a 200
      expect((await fetch(`${base}/v1/content/catalog`)).status).toBe(503);
      expect(unavailable.generations.current()).toBeNull();
    } finally {
      await unavailable.close();
    }

    const { view } = await loadCurrentGeneration(BAKED_GENERATIONS_DIR);
    const source = staticGenerationSource(view);
    const served = createContentApp({ generations: source });
    try {
      expect(served.generations).toBe(source);
      const base = await listen(served);
      const res = await fetch(`${base}/v1/content/catalog`);
      expect(res.status).toBe(200);
      expect(res.headers.get("x-content-generation")).toBe(view.generationId);
    } finally {
      await served.close();
    }
  });
});

describe("W6-D store serving: legacy-route headers (T6)", () => {
  let app: ContentAppInstance;
  let base: string;
  let view: GenerationStoreView;

  beforeAll(async () => {
    view = (await loadCurrentGeneration(BAKED_GENERATIONS_DIR)).view;
    app = createContentApp({ config: { ...TEST_CONFIG } }); // default path: the baked generation
    base = await listen(app);
  });

  afterAll(async () => {
    await app?.close();
  });

  it("the default app serves the baked generation and is ready", async () => {
    expect(app.generations.current()?.generationId).toBe(view.generationId);
    const ready = await fetch(`${base}/health/ready`);
    expect(ready.status).toBe(200);
    const body = (await ready.json()) as { checks?: Record<string, { status: string }> };
    expect(body.checks?.catalog?.status).toBe("ok");
  });

  it("/v1/content/catalog and /v1/topics/:slug: Cache-Control public, max-age=60 and x-content-generation = the served generationId", async () => {
    for (const p of ["/v1/content/catalog", "/v1/topics/MAT-03-bolme-bolunebilme"]) {
      const res = await fetch(`${base}${p}`);
      expect(res.status, p).toBe(200);
      expect(res.headers.get("cache-control"), p).toBe("public, max-age=60");
      expect(res.headers.get("x-content-generation"), p).toBe(view.generationId);
      expect(res.headers.get("content-type"), p).toMatch(/^application\/json/);
    }
  });

  it("a handler-produced legacy 404 (unknown topic / subject) is no-store; a router-level 404 carries no Cache-Control", async () => {
    for (const p of ["/v1/topics/w6d-unknown-topic", "/v1/subjects/w6d-unknown-subject/topics"]) {
      const res = await fetch(`${base}${p}`);
      expect(res.status, p).toBe(404);
      expect(res.headers.get("cache-control"), p).toBe("no-store");
      expect(res.headers.get("x-content-generation"), p).toBeNull();
      const body = (await res.json()) as { success?: boolean; error?: { code?: string; statusCode?: number } };
      expect(body.success, p).toBe(false);
      expect(body.error?.code, p).toBe("NOT_FOUND");
      expect(body.error?.statusCode, p).toBe(404);
    }
    const unmatched = await fetch(`${base}/v1/w6d-unmatched-route`);
    expect(unmatched.status).toBe(404);
    expect(unmatched.headers.get("cache-control")).toBeNull();
  });
});
