/**
 * W11-N app factory tests, default lane (WAVE11_EXECUTION_BRIEF §4 "W11-N"):
 * - production without a database → `createNotificationsApp` throws (fail closed); an injected client is accepted;
 * - routes are exactly the fleet's `/health/live`, `/health/ready`, `/v1/meta`; no user route exists (D-W11-3);
 * - with no database outside production, `/health/ready` is truthful: HTTP 200, `status: "ok"`,
 *   `checks.database = not_configured` (nothing registered), and the worker is reported off.
 */

import { afterEach, describe, expect, it } from "vitest";
import { createNotificationsApp, type NotificationsAppInstance } from "../app.js";
import { createSpySql } from "./support/spy-sql.js";

describe("W11-N createNotificationsApp", () => {
  const opened: NotificationsAppInstance[] = [];

  afterEach(async () => {
    while (opened.length > 0) await opened.pop()!.close();
  });

  async function listen(app: NotificationsAppInstance): Promise<string> {
    opened.push(app);
    const { port } = await app.server.listen(0, "127.0.0.1");
    return `http://127.0.0.1:${port}`;
  }

  it("production without a Notifications database URL → throws (no fallback)", () => {
    expect(() => createNotificationsApp({ config: { environment: "production", databaseUrl: undefined } })).toThrow(
      /NOTIFICATIONS_DATABASE_URL is required in production/
    );
  });

  it("production with an injected client starts and registers the persistence check", async () => {
    const spy = createSpySql();
    const app = createNotificationsApp({ config: { environment: "production", port: 0 }, dbClient: spy.sql });
    const base = await listen(app);
    const res = await fetch(`${base}/health/ready`);
    const body = (await res.json()) as { status: string; checks: Record<string, { status: string }> };
    expect(res.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.checks.persistence?.status).toBe("ok");
  });

  it("development without a database → ready 200, status ok, checks.database not_configured", async () => {
    const app = createNotificationsApp({ config: { environment: "development", databaseUrl: undefined, port: 0 } });
    const base = await listen(app);
    const live = await fetch(`${base}/health/live`);
    expect(live.status).toBe(200);
    const res = await fetch(`${base}/health/ready`);
    const body = (await res.json()) as { status: string; checks: Record<string, { status: string }> };
    expect(res.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.checks.database?.status).toBe("not_configured");
  });

  it("an unreachable database makes /health/ready 503 (truthful)", async () => {
    const failing = createSpySql();
    const broken = new Proxy(failing.sql as unknown as (...a: unknown[]) => unknown, {
      apply: () => Promise.reject(new Error("connection refused")),
    }) as unknown as typeof failing.sql;
    const app = createNotificationsApp({ config: { environment: "test", port: 0 }, dbClient: broken });
    const base = await listen(app);
    const res = await fetch(`${base}/health/ready`);
    expect(res.status).toBe(503);
  });

  it("/v1/meta reports the truthful capability set: mock channels only, worker off, no user routes", async () => {
    const app = createNotificationsApp({ config: { environment: "test", port: 0 } });
    const base = await listen(app);
    const res = await fetch(`${base}/v1/meta`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      service: "kpss-notifications-api",
      environment: "test",
      capabilities: {
        durableRecord: true,
        channels: ["mock-push", "mock-email"],
        mockChannelsOnly: true,
        deliveryWorkerEnabled: false,
        userRoutes: false,
      },
    });
  });

  it("serves no user route (D-W11-3): inbox-like paths are 404", async () => {
    const app = createNotificationsApp({ config: { environment: "test", port: 0 } });
    const base = await listen(app);
    for (const path of ["/v1/notifications", "/v1/notifications/inbox", "/v1/me/notifications"]) {
      const res = await fetch(`${base}${path}`);
      expect(res.status, path).toBe(404);
    }
  });
});
