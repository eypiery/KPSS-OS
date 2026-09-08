import { afterEach, describe, expect, it } from "vitest";
import type { TokenVerifier } from "@kpss/contracts";
import {
  HttpServer,
  createAuthMiddleware,
  createServiceAuthHeaders,
  createServiceAuthPolicy,
  requireAuthenticatedUser,
  requireServiceAuth,
} from "../index.js";

const CORE_PROGRESS = "synthetic-core-to-progress-request-credential";
const CORE_ANALYTICS = "synthetic-core-to-analytics-request-credential";
const PLANNER_PROGRESS = "synthetic-planner-to-progress-request-credential";
const LEGACY_UNIVERSAL = "synthetic-stage0-universal-request-credential";

const servers: HttpServer[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function startCallee(
  serviceName: string,
  registry: Record<string, string>,
): Promise<string> {
  const server = new HttpServer({ serviceName });
  servers.push(server);
  const policy = createServiceAuthPolicy({
    registryJson: JSON.stringify(registry),
    legacySecret: LEGACY_UNIVERSAL,
    configName: `${serviceName.toUpperCase().replace(/-/g, "_")}_SERVICE_AUTH_CALLERS_JSON`,
  });

  server.get("/v1/internal/probe", (ctx) => ({ principal: requireServiceAuth(ctx, policy) }));
  const { port } = await server.listen(0, "127.0.0.1");
  return `http://127.0.0.1:${port}`;
}

async function status(baseUrl: string, callerId: string, credential: string): Promise<number> {
  const response = await fetch(`${baseUrl}/v1/internal/probe`, {
    headers: createServiceAuthHeaders({ callerId, credential }),
  });
  return response.status;
}

describe("M9.5 request-level workload-identity boundary", () => {
  it("prevents cross-callee replay so no single Stage-1 secret opens both services", async () => {
    const progress = await startCallee("progress-api", { core: CORE_PROGRESS });
    const analytics = await startCallee("analytics-api", { core: CORE_ANALYTICS });

    expect(await status(progress, "core", CORE_PROGRESS)).toBe(200);
    expect(await status(analytics, "core", CORE_PROGRESS)).toBe(403);
    expect(await status(analytics, "core", CORE_ANALYTICS)).toBe(200);
    expect(await status(progress, "core", CORE_ANALYTICS)).toBe(403);
  });

  it("isolates two callers accepted by the same callee", async () => {
    const progress = await startCallee("progress-api", {
      core: CORE_PROGRESS,
      "planner-api": PLANNER_PROGRESS,
    });

    expect(await status(progress, "core", CORE_PROGRESS)).toBe(200);
    expect(await status(progress, "planner-api", PLANNER_PROGRESS)).toBe(200);
    expect(await status(progress, "planner-api", CORE_PROGRESS)).toBe(403);
    expect(await status(progress, "core", PLANNER_PROGRESS)).toBe(403);
  });

  it("prevents generic header options from overriding the configured workload identity", async () => {
    const progress = await startCallee("progress-api", { core: CORE_PROGRESS });
    const headers = createServiceAuthHeaders(
      { callerId: "core", credential: CORE_PROGRESS },
      {
        "X-Service-Caller": "attacker-api",
        "X-Service-Auth": "synthetic-attacker-credential",
      },
    );

    expect((await fetch(`${progress}/v1/internal/probe`, { headers })).status).toBe(200);
    expect(Object.keys(headers).filter((name) => name.toLowerCase() === "x-service-caller")).toHaveLength(1);
    expect(Object.keys(headers).filter((name) => name.toLowerCase() === "x-service-auth")).toHaveLength(1);
  });

  it("rejects missing caller, unknown caller, wrong secret, legacy fallback, and service Bearer", async () => {
    const progress = await startCallee("progress-api", { core: CORE_PROGRESS });

    const missingCaller = await fetch(`${progress}/v1/internal/probe`, {
      headers: { "x-service-auth": CORE_PROGRESS },
    });
    const unknownCaller = await status(progress, "unknown-api", CORE_PROGRESS);
    const wrongSecret = await status(progress, "core", "synthetic-wrong-request-credential");
    const legacy = await status(progress, "core", LEGACY_UNIVERSAL);
    const serviceBearer = await fetch(`${progress}/v1/internal/probe`, {
      headers: { Authorization: `Bearer ${CORE_PROGRESS}` },
    });

    expect(missingCaller.status).toBe(403);
    expect(unknownCaller).toBe(403);
    expect(wrongSecret).toBe(403);
    expect(legacy).toBe(403);
    expect(serviceBearer.status).toBe(403);
  });

  it("keeps workload credentials separate from the user Authorization path", async () => {
    const verifier: TokenVerifier = {
      verifyToken: async (token) =>
        token === "synthetic-user-jwt"
          ? { valid: true, claims: { sub: "00000000-0000-4000-8000-000000000001" } }
          : { valid: false, error: "invalid" },
    };
    const server = new HttpServer({ serviceName: "mixed-auth-test" });
    servers.push(server);
    server.use(createAuthMiddleware(verifier, { optional: true }));
    const policy = createServiceAuthPolicy({
      registryJson: JSON.stringify({ core: CORE_PROGRESS }),
      legacySecret: LEGACY_UNIVERSAL,
      configName: "MIXED_AUTH_TEST_SERVICE_AUTH_CALLERS_JSON",
    });
    server.get("/v1/internal/probe", (ctx) => ({ principal: requireServiceAuth(ctx, policy) }));
    server.get("/v1/user/probe", (ctx) => ({ userId: requireAuthenticatedUser(ctx).userId }));
    const { port } = await server.listen(0, "127.0.0.1");
    const baseUrl = `http://127.0.0.1:${port}`;

    const userOnWorkloadRoute = await fetch(`${baseUrl}/v1/internal/probe`, {
      headers: { Authorization: "Bearer synthetic-user-jwt" },
    });
    const workloadOnUserRoute = await fetch(`${baseUrl}/v1/user/probe`, {
      headers: createServiceAuthHeaders({ callerId: "core", credential: CORE_PROGRESS }),
    });
    const userOnUserRoute = await fetch(`${baseUrl}/v1/user/probe`, {
      headers: { Authorization: "Bearer synthetic-user-jwt" },
    });

    expect(userOnWorkloadRoute.status).toBe(403);
    expect(workloadOnUserRoute.status).toBe(401);
    expect(userOnUserRoute.status).toBe(200);
    await expect(userOnUserRoute.json()).resolves.toEqual({
      userId: "00000000-0000-4000-8000-000000000001",
    });
  });
});
