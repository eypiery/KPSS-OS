import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createGameApp, type GameAppInstance } from "../app.js";
import { HEADER_REQUEST_ID } from "@kpss/contracts";

describe("Services: Game API Foundation Smoke & Integration", () => {
  let app: GameAppInstance;
  let serverUrl: string;

  beforeAll(async () => {
    // Port 0 binds to an available ephemeral port
    app = createGameApp({ port: 0, environment: "test" });
    const { port } = await app.server.listen(0);
    serverUrl = `http://localhost:${port}`;
  });

  afterAll(async () => {
    await app.server.close();
  });

  it("GET /health/live returns 200 OK with liveness info", async () => {
    const res = await fetch(`${serverUrl}/health/live`);
    expect(res.status).toBe(200);

    const body = (await res.json()) as { status: string; service: string; uptimeSeconds: number };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("kpss-game-api");
    expect(typeof body.uptimeSeconds).toBe("number");
  });

  it("GET /health/ready returns 200 OK with truthful readiness status", async () => {
    const res = await fetch(`${serverUrl}/health/ready`);
    expect(res.status).toBe(200);

    const body = (await res.json()) as { status: string; checks?: { database?: { status: string } } };
    expect(body.status).toBe("ok");
    expect(body.checks?.database?.status).toBe("not_configured");
  });

  it("GET /v1/meta returns 200 OK with versioned metadata", async () => {
    const res = await fetch(`${serverUrl}/v1/meta`);
    expect(res.status).toBe(200);

    const body = (await res.json()) as { service: string; version: string; environment: string };
    expect(body.service).toBe("kpss-game-api");
    expect(body.version).toBe("0.1.0");
    expect(body.environment).toBe("test");
  });

  it("propagates valid x-request-id in response header", async () => {
    const customReqId = "custom-trace-999_ABC";
    const res = await fetch(`${serverUrl}/v1/meta`, {
      headers: {
        [HEADER_REQUEST_ID]: customReqId,
      },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get(HEADER_REQUEST_ID)).toBe(customReqId);
  });

  it("generates safe request ID if client request ID is omitted", async () => {
    const res = await fetch(`${serverUrl}/v1/meta`);
    expect(res.status).toBe(200);
    const responseId = res.headers.get(HEADER_REQUEST_ID);
    expect(responseId).toBeDefined();
    expect(responseId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  });

  it("returns 404 Problem Details for unknown routes", async () => {
    const res = await fetch(`${serverUrl}/v1/unknown-endpoint`);
    expect(res.status).toBe(404);

    const body = (await res.json()) as { success: boolean; error: { code: string; message: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("NOT_FOUND");
  });
});
