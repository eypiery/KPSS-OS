import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createGameApp, type GameAppInstance } from "../app.js";
import { TestTokenVerifier, JsonLogger, type LogEntry } from "@kpss/service-core";
import { HEADER_REQUEST_ID } from "@kpss/contracts";

describe("Services: Game API Protected Auth Session & Security Bounds", () => {
  let app: GameAppInstance;
  let testVerifier: TestTokenVerifier;
  let serverUrl: string;
  const capturedLogs: LogEntry[] = [];

  const VALID_USER_SUB = "test-user-uuid-999";
  const VALID_TOKEN = "valid-test-access-token-12345";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(VALID_TOKEN, {
      sub: VALID_USER_SUB,
      email: "test@kpss.test",
      role: "authenticated",
    });

    const testLogger = new JsonLogger({
      serviceName: "kpss-game-api-test",
      outputStream: (entry) => capturedLogs.push(entry),
    });

    app = createGameApp({
      config: { port: 0, environment: "test" },
      verifier: testVerifier,
      logger: testLogger,
    });

    const { port } = await app.server.listen(0);
    serverUrl = `http://localhost:${port}`;
  });

  afterAll(async () => {
    await app.server.close();
  });

  it("GET /v1/auth/session without Authorization header returns 401 Unauthorized", async () => {
    const res = await fetch(`${serverUrl}/v1/auth/session`);
    expect(res.status).toBe(401);

    const body = (await res.json()) as { success: boolean; error: { code: string; message: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
    expect(body.error.message).toContain("User authentication required");
  });

  it("GET /v1/auth/session with malformed Authorization header (non-Bearer) returns 401", async () => {
    const res = await fetch(`${serverUrl}/v1/auth/session`, {
      headers: {
        Authorization: "Basic dXNlcjpwYXNz",
      },
    });
    expect(res.status).toBe(401);
  });

  it("GET /v1/auth/session with invalid / unverified token returns 401", async () => {
    const res = await fetch(`${serverUrl}/v1/auth/session`, {
      headers: {
        Authorization: "Bearer invalid-token-abc",
      },
    });
    expect(res.status).toBe(401);

    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("GET /v1/auth/session with valid token returns 200 OK with minimal proof payload", async () => {
    const customRequestId = "trace-game-auth-001";
    const res = await fetch(`${serverUrl}/v1/auth/session`, {
      headers: {
        Authorization: `Bearer ${VALID_TOKEN}`,
        [HEADER_REQUEST_ID]: customRequestId,
      },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get(HEADER_REQUEST_ID)).toBe(customRequestId);

    const body = (await res.json()) as Record<string, unknown>;
    // Strictly minimal response
    expect(body.authenticated).toBe(true);
    // MUST NOT leak token, secret keys, or unneeded sensitive internals
    expect(body.token).toBeUndefined();
    expect(body.email).toBeUndefined();
    expect(body.serviceRole).toBeUndefined();
  });

  it("never echoes Authorization header or token in response headers", async () => {
    const res = await fetch(`${serverUrl}/v1/auth/session`, {
      headers: {
        Authorization: `Bearer ${VALID_TOKEN}`,
      },
    });

    expect(res.headers.get("authorization")).toBeNull();
    expect(res.headers.get("Authorization")).toBeNull();
  });

  it("never logs raw Authorization header or Bearer tokens in structured log output", () => {
    const logString = JSON.stringify(capturedLogs);
    expect(logString).not.toContain(VALID_TOKEN);
    expect(logString).not.toContain("Bearer valid-test");
  });
});
