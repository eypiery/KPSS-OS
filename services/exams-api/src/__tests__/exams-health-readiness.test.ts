/**
 * @fileoverview CODEX HIGH-1 regression — Exams `/health/ready` must truthfully
 * reflect the registered database health check, never a hard-coded "ready".
 *
 * Liveness (`/health`, `/health/live`) stays process-only.
 */

import type { Sql } from "postgres";
import { afterEach, describe, expect, it } from "vitest";
import { HealthCheckManager, HttpServer, TestTokenVerifier } from "@kpss/service-core";
import { createExamsApp, type ExamsAppInstance } from "../app.js";
import { InMemoryExamsRepository } from "../adapters/in-memory-exams-adapter.js";
import { registerHealthRoutes } from "../routes/health.js";

/** Tagged-template stub for `checkExamsDbHealth` (`await sql\`SELECT 1\``). */
const okSql = (() => Promise.resolve([{ ok: 1 }])) as unknown as Sql;
const failSql = (() => Promise.reject(new Error("ECONNREFUSED: exams database unreachable"))) as unknown as Sql;

describe("CODEX HIGH-1: Exams /health/ready reflects real database health", () => {
  let app: ExamsAppInstance | undefined;
  let bare: HttpServer | undefined;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = undefined;
    }
    if (bare) {
      await bare.close();
      bare = undefined;
    }
  });

  function makeApp(sql: Sql | undefined): ExamsAppInstance {
    return createExamsApp({
      config: { port: 0, environment: "test", serviceName: "kpss-exams-api" },
      verifier: new TestTokenVerifier(),
      repository: new InMemoryExamsRepository(),
      sql,
    });
  }

  it("A. DB healthy → 200 + status ok, and the exams_database check is what was consulted", async () => {
    app = makeApp(okSql);
    const { port } = await app.server.listen(0);
    const res = await fetch(`http://127.0.0.1:${port}/health/ready`);
    const body = (await res.json()) as { status: string; checks?: Record<string, { status: string }> };

    expect(res.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.checks?.exams_database?.status).toBe("ok");
    expect(body.status).not.toBe("ready"); // never the old hard-coded literal
  });

  it("B. DB check FAILS (connection rejected) → 503 + status unhealthy, not ready", async () => {
    app = makeApp(failSql);
    const { port } = await app.server.listen(0);
    const res = await fetch(`http://127.0.0.1:${port}/health/ready`);
    const body = (await res.json()) as { status: string; checks?: Record<string, { status: string }> };

    expect(res.status).toBe(503);
    expect(body.status).toBe("unhealthy");
    expect(body.checks?.exams_database?.status).toBe("failed");
    expect(body.status).not.toBe("ready");
  });

  it("B2. a registered check that THROWS → 503 + unhealthy (manager's own catch)", async () => {
    app = makeApp(okSql);
    app.healthManager.registerCheck("probe", async () => {
      throw new Error("boom");
    });
    const { port } = await app.server.listen(0);
    const res = await fetch(`http://127.0.0.1:${port}/health/ready`);
    const body = (await res.json()) as { status: string };

    expect(res.status).toBe(503);
    expect(body.status).toBe("unhealthy");
  });

  it("C. NO check registered (not configured) → 503, never reports ready", async () => {
    bare = new HttpServer({ serviceName: "kpss-exams-api" });
    registerHealthRoutes(bare, new HealthCheckManager(), "kpss-exams-api", Date.now());
    const { port } = await bare.listen(0);
    const res = await fetch(`http://127.0.0.1:${port}/health/ready`);
    const body = (await res.json()) as { status: string; checks?: Record<string, { status: string }> };

    expect(res.status).toBe(503);
    expect(body.status).not.toBe("ready");
    expect(body.checks?.database?.status).toBe("not_configured");
  });

  it("D. liveness is unaffected: /health and /health/live are 200 with no DB consulted", async () => {
    app = makeApp(failSql); // DB is down …
    const { port } = await app.server.listen(0);

    const health = await fetch(`http://127.0.0.1:${port}/health`);
    expect(health.status).toBe(200);
    expect((await health.json()).status).toBe("ok");

    const live = await fetch(`http://127.0.0.1:${port}/health/live`);
    expect(live.status).toBe(200);
    expect((await live.json()).status).toBe("alive"); // … yet liveness stays alive
  });

  it("E. G3 readiness parser compatibility: the exact bodies from A/B/C are accepted/rejected correctly", async () => {
    // The G3 gate (.github/workflows/security-gate.yml) accepts iff:
    //   "status":"ok|ready"  AND NOT "not_configured"  AND NOT "status":"unhealthy|not_ready"
    const g3Accepts = (b: string) =>
      /"status" ?: ?"(ready|ok)"/.test(b) &&
      !/not_configured/.test(b) &&
      !/"status" ?: ?"(unhealthy|not_ready)"/.test(b);

    app = makeApp(okSql);
    const { port } = await app.server.listen(0);
    const healthyBody = await (await fetch(`http://127.0.0.1:${port}/health/ready`)).text();
    expect(g3Accepts(healthyBody)).toBe(true);

    // canonical getReady() shapes for the failure / not-configured cases (proven live in B & C)
    expect(g3Accepts(JSON.stringify({ status: "unhealthy", checks: { exams_database: { status: "failed" } } }))).toBe(
      false,
    );
    expect(g3Accepts(JSON.stringify({ status: "ok", checks: { database: { status: "not_configured" } } }))).toBe(false);
  });
});
