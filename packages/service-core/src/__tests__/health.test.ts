import { describe, it, expect } from "vitest";
import { HealthCheckManager } from "../health.js";

describe("Service Core: Health & Readiness Model", () => {
  it("getLive returns ok status without requiring a database", () => {
    const manager = new HealthCheckManager();
    const startTime = Date.now() - 5000;

    const live = manager.getLive("kpss-game-api", startTime);
    expect(live.status).toBe("ok");
    expect(live.service).toBe("kpss-game-api");
    expect(live.uptimeSeconds).toBeGreaterThanOrEqual(5);
    expect(live.timestamp).toBeDefined();
  });

  it("getReady reports truthful status when no database is configured", async () => {
    const manager = new HealthCheckManager();
    const startTime = Date.now() - 2000;

    const ready = await manager.getReady("kpss-game-api", startTime);
    expect(ready.status).toBe("ok");
    expect(ready.checks?.database?.status).toBe("not_configured");
    expect(ready.checks?.database?.message).toContain("No database dependencies registered");
  });

  it("getReady reports ok when all registered dependency checks succeed", async () => {
    const manager = new HealthCheckManager();
    manager.registerCheck("redis", async () => ({ ok: true }));
    manager.registerCheck("broker", async () => ({ ok: true }));

    const ready = await manager.getReady("kpss-game-api", Date.now());
    expect(ready.status).toBe("ok");
    expect(ready.checks?.redis?.status).toBe("ok");
    expect(ready.checks?.broker?.status).toBe("ok");
    expect(ready.checks?.redis?.latencyMs).toBeDefined();
  });

  it("getReady reports unhealthy when any registered dependency check fails", async () => {
    const manager = new HealthCheckManager();
    manager.registerCheck("db", async () => ({ ok: false, message: "Connection refused" }));
    manager.registerCheck("cache", async () => ({ ok: true }));

    const ready = await manager.getReady("kpss-game-api", Date.now());
    expect(ready.status).toBe("unhealthy");
    expect(ready.checks?.db?.status).toBe("failed");
    expect(ready.checks?.db?.message).toBe("Connection refused");
    expect(ready.checks?.cache?.status).toBe("ok");
  });
});
