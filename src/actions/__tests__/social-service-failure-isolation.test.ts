import { describe, it, expect } from "vitest";
import { SocialServiceClient } from "@/lib/api-edge/social-client";

describe("Social Service Failure Isolation & Edge Resilience", () => {
  it("1. Returns null safely when Social service is completely offline (failure isolation)", async () => {
    const unreachableClient = new SocialServiceClient({
      baseUrl: "http://127.0.0.1:59998",
      timeoutMs: 500,
    });

    const live = await unreachableClient.checkLive();
    expect(live).toBeNull();

    const ready = await unreachableClient.checkReady();
    expect(ready).toBeNull();

    const feed = await unreachableClient.getTimelineFeed("mock-token");
    expect(feed).toBeNull();

    const post = await unreachableClient.createPost("mock-token", { caption: "Test" });
    expect(post).toBeNull();
  });

  it("2. executeSafe executes fallback value when Social operation fails", async () => {
    const unreachableClient = new SocialServiceClient({
      baseUrl: "http://127.0.0.1:59998",
      timeoutMs: 500,
    });

    const safeResult = await unreachableClient.executeSafe(
      async () => {
        const res = await unreachableClient.getMeta();
        if (!res) throw new Error("Social service offline");
        return res.service;
      },
      "fallback-offline"
    );

    expect(safeResult).toBe("fallback-offline");
  });

  it("3. Rejects write without authorization token", async () => {
    const client = new SocialServiceClient();
    const res = await client.createPost("", { caption: "Test" });
    expect(res).toBeNull();
  });
});
