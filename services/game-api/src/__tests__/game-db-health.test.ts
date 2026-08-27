import { describe, it, expect, afterEach } from "vitest";
import { createGameApp, type GameAppInstance } from "../app.js";
import { TestTokenVerifier } from "@kpss/service-core";

describe("Game DB Health & Readiness Isolation Probes", () => {
  let app: GameAppInstance | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
  });

  it("Liveness probe (/health/live) is ALWAYS 200 OK without requiring any database", async () => {
    app = createGameApp({
      config: { port: 0, environment: "test" },
      verifier: new TestTokenVerifier(),
    });

    const { port } = await app.server.listen(0);
    const res = await fetch(`http://localhost:${port}/health/live`);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.service).toBe("kpss-game-api");
    expect(typeof body.uptimeSeconds).toBe("number");
  });

  it("Readiness probe (/health/ready) returns 200 when no database is configured (in-memory mode)", async () => {
    app = createGameApp({
      config: { port: 0, environment: "test" },
      verifier: new TestTokenVerifier(),
    });

    const { port } = await app.server.listen(0);
    const res = await fetch(`http://localhost:${port}/health/ready`);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.checks?.database?.status).toBe("not_configured");
  });

  it("Readiness probe (/health/ready) returns 200 when registered Game DB check passes", async () => {
    app = createGameApp({
      config: { port: 0, environment: "test" },
      verifier: new TestTokenVerifier(),
    });

    // Register a passing health check
    app.healthManager.registerCheck("database", async () => ({
      ok: true,
      message: "PostgreSQL connected",
    }));

    const { port } = await app.server.listen(0);
    const res = await fetch(`http://localhost:${port}/health/ready`);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.checks?.database?.status).toBe("ok");
  });

  it("FAILURE ISOLATION: When Game DB is DOWN, /health/live is 200 (alive) while /health/ready is 503 (unhealthy)", async () => {
    app = createGameApp({
      config: { port: 0, environment: "test" },
      verifier: new TestTokenVerifier(),
    });

    // Simulate Game DB being stopped / unreachable
    app.healthManager.registerCheck("database", async () => ({
      ok: false,
      message: "Connection refused: postgres:5433",
    }));

    const { port } = await app.server.listen(0);

    // 1. Process liveness remains 200 OK (no process crash)
    const liveRes = await fetch(`http://localhost:${port}/health/live`);
    expect(liveRes.status).toBe(200);
    const liveBody = await liveRes.json();
    expect(liveBody.status).toBe("ok");

    // 2. Readiness probe truthfully reports 503 Service Unavailable
    const readyRes = await fetch(`http://localhost:${port}/health/ready`);
    expect(readyRes.status).toBe(503);
    const readyBody = await readyRes.json();
    expect(readyBody.status).toBe("unhealthy");
    expect(readyBody.checks?.database?.status).toBe("failed");
    expect(readyBody.checks?.database?.message).toContain("Connection refused");
  });
});
