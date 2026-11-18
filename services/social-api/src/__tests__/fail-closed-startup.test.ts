/**
 * W11-S test (8) (WAVE11_EXECUTION_BRIEF §4 "W11-S"; D-W11-6):
 * - `production` without a Social DB URL → `createSocialApp` throws (no silent in-memory fallback);
 * - `development` without a DB URL → `GET /health/ready` is HTTP 200, `status: "ok"`, and reports
 *   `checks.persistenceMode = { status: "not_configured", message: "in-memory-persistence" }`;
 * - injected repositories are an explicit choice: no `persistenceMode` entry, and production accepts them.
 */

import { describe, it, expect, afterEach } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import { createSocialApp, type SocialAppInstance } from "../app.js";
import { createInMemorySocialRepositories } from "../adapters/in-memory-social-repository.js";

describe("W11-S fail-closed startup and truthful fallback reporting", () => {
  const opened: SocialAppInstance[] = [];

  afterEach(async () => {
    while (opened.length > 0) await opened.pop()!.close();
  });

  interface ReadyBody {
    status: string;
    checks?: Record<string, { status: string; message?: string } | undefined>;
  }

  async function ready(app: SocialAppInstance): Promise<{ status: number; body: ReadyBody }> {
    opened.push(app);
    const { port } = await app.server.listen(0);
    const res = await fetch(`http://127.0.0.1:${port}/health/ready`);
    return { status: res.status, body: (await res.json()) as ReadyBody };
  }

  it("production without SOCIAL_DATABASE_URL → createSocialApp throws", () => {
    expect(() =>
      createSocialApp({
        config: { port: 0, environment: "production", databaseUrl: undefined },
        verifier: new TestTokenVerifier(),
      })
    ).toThrow(/SOCIAL_DATABASE_URL is required in production/);
  });

  it("production with injected repositories starts (an explicit choice, not a silent fallback)", async () => {
    const app = createSocialApp({
      config: { port: 0, environment: "production", databaseUrl: undefined },
      verifier: new TestTokenVerifier(),
      repositories: createInMemorySocialRepositories(),
    });
    const { status, body } = await ready(app);
    expect(status).toBe(200);
    expect(body.checks?.persistenceMode).toBeUndefined();
  });

  it("development without a DB URL → /health/ready 200, status ok, checks.persistenceMode = not_configured", async () => {
    const app = createSocialApp({
      config: { port: 0, environment: "development", databaseUrl: undefined },
      verifier: new TestTokenVerifier(),
    });
    const { status, body } = await ready(app);
    expect(status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.checks?.persistenceMode).toEqual({ status: "not_configured", message: "in-memory-persistence" });
    expect(body.checks?.persistence?.status).toBe("ok");
  });

  it("test environment with injected repositories → no persistenceMode entry", async () => {
    const app = createSocialApp({
      config: { port: 0, environment: "test", databaseUrl: undefined },
      verifier: new TestTokenVerifier(),
      repositories: createInMemorySocialRepositories(),
    });
    const { status, body } = await ready(app);
    expect(status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.checks?.persistenceMode).toBeUndefined();
  });
});
