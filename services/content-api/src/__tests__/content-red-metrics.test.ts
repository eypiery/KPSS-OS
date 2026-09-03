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
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RedMetricsRegistry } from "@kpss/service-core";
import { createContentApp, type ContentAppInstance } from "../app.js";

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
