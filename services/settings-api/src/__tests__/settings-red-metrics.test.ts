/**
 * @fileoverview RED Metrics verification for Settings API (W0-C6 coverage close).
 *
 * Settings API already wires `createRedMetricsMiddleware` (see app.ts); this test
 * closes the Wave-0 RED-coverage gate for the one current service that lacked a
 * dedicated proof file. Proves, on the common `@kpss/service-core` seam:
 *   1. success observation (2xx) with a monotonic duration
 *   2. failure observation (4xx, auth-rejected) increments errors
 *   3. duration histogram populated
 *   4. operation key is the stable registered route template
 *   5. no user id / auth token appears in the snapshot
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { RedMetricsRegistry, TestTokenVerifier } from "@kpss/service-core";
import { createSettingsApp, type SettingsAppInstance } from "../app.js";
import { InMemorySettingsRepository } from "../adapters/in-memory-settings-repository.js";

const SERVICE = "kpss-settings-api";
const USER_ID = "77778888-9999-4aaa-8bbb-ccccdddd0001";
const AUTH_TOKEN = "valid-settings-red-token";

describe("W0-C6: Settings API RED metrics", () => {
  let app: SettingsAppInstance;
  let baseUrl: string;
  let registry: RedMetricsRegistry;

  beforeAll(async () => {
    registry = new RedMetricsRegistry();
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(AUTH_TOKEN, { sub: USER_ID, email: "settings_red@kpss.test", role: "authenticated" });

    app = createSettingsApp({
      config: { port: 0, environment: "test", serviceName: SERVICE },
      verifier,
      repository: new InMemorySettingsRepository(),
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
    const res = await fetch(`${baseUrl}/health/live`);
    expect(res.status).toBe(200);

    const svc = registry.getSnapshot().services[SERVICE];
    expect(svc.totalRequests).toBe(1);
    expect(svc.totalErrors).toBe(0);
    const op = svc.operations["/health/live"];
    expect(op.methods.GET.statusClasses["2xx"]).toBe(1);
    expect(op.duration.count).toBe(1);
    expect(op.duration.totalMs).toBeGreaterThan(0);
  });

  it("records an auth-rejected request (4xx) under the stable route template", async () => {
    const res = await fetch(`${baseUrl}/v1/settings`);
    expect(res.status).toBe(401);

    const svc = registry.getSnapshot().services[SERVICE];
    expect(svc.totalErrors).toBe(1);
    expect(svc.operations["/v1/settings"]).toBeDefined();
    expect(svc.operations["/v1/settings"].methods.GET.statusClasses["4xx"]).toBe(1);
  });

  it("the snapshot never contains a user id or auth token", async () => {
    await fetch(`${baseUrl}/v1/settings`, { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } });
    await fetch(`${baseUrl}/v1/settings/export`, { headers: { Authorization: `Bearer ${AUTH_TOKEN}` } });

    const raw = registry.formatBaselineSnapshot();
    expect(raw).not.toContain(USER_ID);
    expect(raw).not.toContain(AUTH_TOKEN);
    expect(raw).not.toContain("settings_red@kpss.test");
  });
});
