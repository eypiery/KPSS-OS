import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createAiApp, type AiAppInstance } from "../app.js";
import { TestTokenVerifier } from "@kpss/service-core";
import type { AiChatResponse, AiMetaDto, AiHealthResponse } from "@kpss/contracts";

describe("AI API REST Endpoints (/health, /v1/meta, /v1/chat)", () => {
  let app: AiAppInstance;
  let testVerifier: TestTokenVerifier;
  let serverUrl: string;

  const VALID_USER_ID = "verified-sub-user-ai-01";
  const VALID_TOKEN = "test-ai-token-111";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(VALID_TOKEN, {
      sub: VALID_USER_ID,
      email: "student@kpss.test",
      role: "authenticated",
    });

    app = createAiApp({
      config: { port: 0, environment: "test", fakeAiEnabled: true },
      verifier: testVerifier,
    });

    const { port } = await app.server.listen(0);
    serverUrl = `http://localhost:${port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  it("1. GET /health/live returns 200 OK without requiring LLM inference", async () => {
    const res = await fetch(`${serverUrl}/health/live`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as AiHealthResponse;
    expect(body.status).toBe("ok");
    expect(body.service).toBe("kpss-ai-api");
  });

  it("2. GET /health/ready returns 200 with valid provider configuration", async () => {
    const res = await fetch(`${serverUrl}/health/ready`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as AiHealthResponse;
    expect(body.status).toBe("ok");
    expect(body.checks?.providers?.status).toBe("ok");
  });

  it("3. GET /v1/meta returns capabilities", async () => {
    const res = await fetch(`${serverUrl}/v1/meta`);
    expect(res.status).toBe(200);
    const meta = (await res.json()) as AiMetaDto;
    expect(meta.service).toBe("kpss-ai-api");
    expect(meta.capabilities.textGeneration).toBe(true);
    expect(meta.capabilities.streaming).toBe(true);
  });

  it("4. POST /v1/chat without auth header returns 401 Unauthorized", async () => {
    const res = await fetch(`${serverUrl}/v1/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Bugün ne çalışayım?" }),
    });

    expect(res.status).toBe(401);
  });

  it("5. POST /v1/chat with valid token returns complete JSON response", async () => {
    const res = await fetch(`${serverUrl}/v1/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${VALID_TOKEN}`,
      },
      body: JSON.stringify({ message: "Tarih çalışma önerisi ver." }),
    });

    expect(res.status).toBe(200);
    const data = (await res.json()) as AiChatResponse;
    expect(data.content).toBeDefined();
    expect(data.provider).toBe("fake_ai");
    expect(data.invocations?.length).toBeGreaterThanOrEqual(1);
  });

  it("6. POST /v1/chat with streaming returns NDJSON stream of token events followed by done event", async () => {
    const res = await fetch(`${serverUrl}/v1/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
        Authorization: `Bearer ${VALID_TOKEN}`,
      },
      body: JSON.stringify({ message: "Matematik önerisi ver.", stream: true }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");

    const text = await res.text();
    const lines = text.trim().split("\n");
    expect(lines.length).toBeGreaterThanOrEqual(2);

    const tokenEvents = lines
      .map((l) => JSON.parse(l))
      .filter((e) => e.type === "token");
    const doneEvents = lines
      .map((l) => JSON.parse(l))
      .filter((e) => e.type === "done");

    expect(tokenEvents.length).toBeGreaterThan(0);
    expect(doneEvents.length).toBe(1);
    expect(doneEvents[0].content).toBeDefined();
  });
});
