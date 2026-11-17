/**
 * @fileoverview RED Metrics verification for Content API (W0-G4e).
 *
 * Proves, on the common `@kpss/service-core` HTTP request seam:
 *   1. success observation (2xx) with a monotonic duration
 *   2. failure observation (4xx) increments errors
 *   3. duration histogram is populated
 *   4. the OPERATION key is the stable registered route template
 *   5. dynamic identifiers (topic/subject slugs) never enter an operation key
 *      or the snapshot at all
 *   6. no lesson/content body, topic/version id, query content, or auth data
 *      appears anywhere in the snapshot
 *
 * Serving behaviour is not altered — the middleware only observes.
 *
 * W6-F (WAVE6_EXECUTION_BRIEF §4 "W6-F"): the delivery routes (`routes/delivery.ts`) on the same RED seam key their
 * operations by route template — no artifactKey, generationId or content-version id ever enters a label or the
 * snapshot (proved on a bare HttpServer with the RED middleware, independent of W6-D's routes/index.ts wiring).
 */

import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { HttpServer, RedMetricsRegistry, createRedMetricsMiddleware } from "@kpss/service-core";
import { createContentApp, type ContentAppInstance } from "../app.js";
import { loadCurrentGeneration } from "../delivery/file-generation-store.js";
import type { GenerationStoreView } from "../delivery/generation-store.js";
import { switchPointer, writeGeneration } from "../delivery/generation-writer.js";
import { registerDeliveryRoutes } from "../routes/delivery.js";

const SERVICE = "kpss-content-api";
// A deliberately identifiable, high-cardinality slug — it must NOT survive into metrics.
const SECRET_TOPIC_SLUG = "gizli-konu-slug-abc123def456";
const SECRET_SUBJECT_SLUG = "gizli-ders-slug-zzz999";

describe("W0-G4e: Content API RED metrics", () => {
  let app: ContentAppInstance;
  let baseUrl: string;
  let registry: RedMetricsRegistry;

  beforeAll(async () => {
    registry = new RedMetricsRegistry();
    app = createContentApp({
      config: { port: 0, environment: "test", serviceName: SERVICE },
      metricsRegistry: registry,
    });
    const { port } = await app.server.listen(0);
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => registry.reset());

  it("records a successful GET (2xx) with a duration", async () => {
    const res = await fetch(`${baseUrl}/v1/content/version`);
    expect(res.status).toBe(200);

    const svc = registry.getSnapshot().services[SERVICE];
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(0);

    const op = svc.operations["/v1/content/version"];
    expect(op.methods.GET.statusClasses["2xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
    expect(op.duration.totalMs).toBeGreaterThan(0);
  });

  it("records a failure (4xx) and keeps the stable route template for a dynamic slug", async () => {
    const res = await fetch(`${baseUrl}/v1/topics/${SECRET_TOPIC_SLUG}`);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);

    const svc = registry.getSnapshot().services[SERVICE];
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(1);

    // the operation is the TEMPLATE, never the concrete slug
    expect(svc.operations["/v1/topics/:slug"]).toBeDefined();
    expect(svc.operations[`/v1/topics/${SECRET_TOPIC_SLUG}`]).toBeUndefined();
    expect(svc.operations[SECRET_TOPIC_SLUG]).toBeUndefined();

    const op = svc.operations["/v1/topics/:slug"];
    expect(op.totalErrors).toBe(1);
    expect(op.methods.GET.statusClasses["4xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
  });

  it("collapses a nested dynamic segment to its template", async () => {
    await fetch(`${baseUrl}/v1/subjects/${SECRET_SUBJECT_SLUG}/topics`);
    const svc = registry.getSnapshot().services[SERVICE];
    expect(svc.operations["/v1/subjects/:slug/topics"]).toBeDefined();
    expect(Object.keys(svc.operations).some((k) => k.includes(SECRET_SUBJECT_SLUG))).toBe(false);
  });

  it("the snapshot never contains a slug, content body, version id, or auth data", async () => {
    await fetch(`${baseUrl}/v1/content/catalog`);
    await fetch(`${baseUrl}/v1/topics/${SECRET_TOPIC_SLUG}`);
    await fetch(`${baseUrl}/v1/subjects/${SECRET_SUBJECT_SLUG}/topics`);
    await fetch(`${baseUrl}/v1/meta`, { headers: { Authorization: "Bearer super-secret-token-value" } });

    const raw = registry.formatBaselineSnapshot();
    expect(raw).not.toContain(SECRET_TOPIC_SLUG);
    expect(raw).not.toContain(SECRET_SUBJECT_SLUG);
    expect(raw).not.toContain("super-secret-token-value");
    expect(raw).not.toContain("Bearer");
    // only bounded dimensions
    const parsed = JSON.parse(raw);
    for (const op of Object.values(parsed.services[SERVICE].operations)) {
      const dims = op as { methods: Record<string, { statusClasses: Record<string, number> }> };
      for (const [method, mb] of Object.entries(dims.methods)) {
        expect(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "ACTION", "OTHER", "UNKNOWN"]).toContain(method);
        for (const sc of Object.keys(mb.statusClasses)) {
          expect(["2xx", "3xx", "4xx", "5xx", "error", "success"]).toContain(sc);
        }
      }
    }
  });

  it("does not alter serving behaviour — the version endpoint still returns its DTO", async () => {
    const res = await fetch(`${baseUrl}/v1/content/version`);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toHaveProperty("version");
  });
});

describe("W6-F: delivery routes RED metrics carry no artifactKey, generationId or version id", () => {
  const DELIVERY_SERVICE = "kpss-content-api-w6f";
  const CONFORMANCE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../contracts/conformance");
  const UNKNOWN_CV = "00000000-0000-4000-8000-0000006cffff";
  let server: HttpServer;
  let url: string;
  let registry: RedMetricsRegistry;
  let view: GenerationStoreView;
  let root: string;
  let cvId: string;
  let cvKey: string;
  let catalogKey: string;
  let poolKey: string;

  beforeAll(async () => {
    const artifacts = JSON.parse(await readFile(path.join(CONFORMANCE, "content-delivery.artifacts.v1.golden.json"), "utf8")) as {
      artifacts: Array<{ name: string; body: Record<string, unknown> }>;
    };
    const ke = JSON.parse(await readFile(path.join(CONFORMANCE, "knowledge-engine.get-content-version-delivery.v1.golden.json"), "utf8")) as {
      vectors: Array<{ response: { contentVersionId: string; publishSequence: number; contentHash: string } }>;
    };
    const art = (name: string) => artifacts.artifacts.find((a) => a.name === name)!.body;
    const cv = ke.vectors[0]!.response;
    cvId = cv.contentVersionId;
    root = await mkdtemp(path.join(os.tmpdir(), "w6f-red-metrics-"));
    const sealed = await writeGeneration(root, {
      generationSequence: 4,
      parentManifestKey: null,
      createdAt: "2026-11-18T13:00:00.000Z",
      origin: "MATERIALIZED",
      sources: { studyContentRevision: null, backbone: null },
      entries: [
        { artifactKind: "catalog", logicalKey: "catalog", body: art("catalog") },
        { artifactKind: "secure_game_pool", logicalKey: "secure_game_pool", body: art("secure-game-pool") },
        {
          artifactKind: "ke_content_version",
          logicalKey: cvId,
          body: cv,
          sourceVersionId: cvId,
          sourcePublishSequence: cv.publishSequence,
          sourceContentHash: cv.contentHash,
          projectionVersion: "ke-delivery-v1",
        },
      ],
    });
    await switchPointer(root, sealed, { reason: "w6f red metrics" });
    view = (await loadCurrentGeneration(root)).view;
    const key = (kind: string) => view.manifest.entries.find((e) => e.artifactKind === kind)!.artifactKey!;
    cvKey = key("ke_content_version");
    catalogKey = key("catalog");
    poolKey = key("secure_game_pool");

    registry = new RedMetricsRegistry();
    server = new HttpServer({ serviceName: DELIVERY_SERVICE });
    server.use(createRedMetricsMiddleware({ serviceName: DELIVERY_SERVICE, registry }));
    registerDeliveryRoutes(server, { generations: { current: () => view, readiness: () => ({ ok: true }) } });
    const { port } = await server.listen(0, "127.0.0.1");
    url = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await server.close();
    await rm(root, { recursive: true, force: true });
  });

  it("operations are the three route templates; 2xx / 3xx / 4xx are observed", async () => {
    registry.reset();
    expect((await fetch(`${url}/v1/content/manifest`)).status).toBe(200);
    expect((await fetch(`${url}/v1/content/manifest`, { headers: { "If-None-Match": `"${view.generationId}"` } })).status).toBe(304);
    expect((await fetch(`${url}/v1/content/artifacts/${catalogKey}`)).status).toBe(200);
    expect((await fetch(`${url}/v1/content/artifacts/${poolKey}`)).status).toBe(404);
    expect((await fetch(`${url}/v1/content/content-versions/${cvId}`)).status).toBe(200);
    expect((await fetch(`${url}/v1/content/content-versions/${UNKNOWN_CV}`)).status).toBe(404);

    const svc = registry.getSnapshot().services[DELIVERY_SERVICE];
    expect(Object.keys(svc.operations).sort()).toEqual(
      ["/v1/content/artifacts/:artifactKey", "/v1/content/content-versions/:contentVersionId", "/v1/content/manifest"].sort(),
    );
    expect(svc.totalRequests).toBe(6);
    expect(svc.operations["/v1/content/artifacts/:artifactKey"].methods.GET.statusClasses["4xx"]).toBe(1);
    expect(svc.operations["/v1/content/content-versions/:contentVersionId"].methods.GET.statusClasses["4xx"]).toBe(1);
  });

  it("the snapshot never contains an artifactKey, generationId, manifestKey or content-version id", async () => {
    await fetch(`${url}/v1/content/artifacts/${cvKey}`);
    await fetch(`${url}/v1/content/content-versions/${cvId}`);
    const raw = registry.formatBaselineSnapshot();
    for (const id of [cvKey, catalogKey, poolKey, view.generationId, view.manifestKey, cvId, UNKNOWN_CV]) {
      expect(raw).not.toContain(id);
    }
    // no 12+ hex run (a key prefix) and no UUID survives into the snapshot
    expect(raw).not.toMatch(/[0-9a-f]{12,}/);
    expect(raw).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
  });
});
