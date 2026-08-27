import { describe, it, expect } from "vitest";
import { AiServiceClient } from "@/lib/api-edge/ai-client";

describe("AI Service Failure Isolation & Edge Resilience", () => {
  it("1. Returns null safely when AI service is completely offline (failure isolation)", async () => {
    // Client pointing to an unreachable port
    const unreachableClient = new AiServiceClient({
      baseUrl: "http://127.0.0.1:59999",
      timeoutMs: 500,
    });

    const live = await unreachableClient.checkLive();
    expect(live).toBeNull();

    const ready = await unreachableClient.checkReady();
    expect(ready).toBeNull();

    const chatRes = await unreachableClient.chat("mock-token", { message: "Test" });
    expect(chatRes).toBeNull();

    const streamRes = await unreachableClient.chatStream("mock-token", { message: "Test" }, () => {});
    expect(streamRes).toBeNull();
  });

  it("2. executeSafe executes fallback value when AI service operation throws", async () => {
    const unreachableClient = new AiServiceClient({
      baseUrl: "http://127.0.0.1:59999",
      timeoutMs: 500,
    });

    const safeResult = await unreachableClient.executeSafe(
      async () => {
        const res = await unreachableClient.getMeta();
        if (!res) throw new Error("AI service unavailable");
        return res.service;
      },
      "fallback-offline"
    );

    expect(safeResult).toBe("fallback-offline");
  });

  it("3. Rejects execution without authorization token", async () => {
    const client = new AiServiceClient();
    const res = await client.chat("", { message: "Test" });
    expect(res).toBeNull();
  });
});
