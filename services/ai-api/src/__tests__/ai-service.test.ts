import { describe, it, expect, beforeEach } from "vitest";
import { StandaloneAiService } from "../domain/ai-service.js";
import {
  FakeAiProvider,
  FakeMultimodalProvider,
  FakeSafetyProvider,
} from "../providers/fake-ai-provider.js";
import type { ProviderBundle } from "../providers/provider-factory.js";
import { isServiceError } from "@kpss/contracts";

describe("AI Service Domain: Multi-Model Routing, Safety & Streaming", () => {
  let bundle: ProviderBundle;
  let aiService: StandaloneAiService;
  const TEST_USER_ID = "verified-user-sub-001";

  beforeEach(() => {
    bundle = {
      providers: {
        fastCoach: new FakeAiProvider({ model: "mock-fast-coach", responseContent: "Hızlı koç yanıtı" }),
        deepReasoning: new FakeAiProvider({ model: "mock-deep-reasoning", responseContent: "Derin strateji planı" }),
        critic: new FakeAiProvider({ model: "mock-critic", responseContent: "Eleştiri: 1. Günlük soru sayısını belirt." }),
        vision: new FakeAiProvider({ model: "mock-vision" }),
        embedding: new FakeAiProvider({ model: "mock-embedding" }),
        safety: new FakeAiProvider({ model: "mock-safety" }),
      },
      visionProvider: new FakeMultimodalProvider(),
      safetyProvider: new FakeSafetyProvider(),
    };

    aiService = new StandaloneAiService(bundle);
  });

  it("1. Rejects execution when userId is missing or empty (403 Forbidden)", async () => {
    try {
      await aiService.executeChat("", { message: "Merhaba" });
      expect.unreachable("Should have thrown 403");
    } catch (err) {
      expect(isServiceError(err)).toBe(true);
      if (isServiceError(err)) {
        expect(err.statusCode).toBe(403);
      }
    }
  });

  it("2. Rejects execution when message is empty (400 Bad Request)", async () => {
    try {
      await aiService.executeChat(TEST_USER_ID, { message: "   " });
      expect.unreachable("Should have thrown 400");
    } catch (err) {
      expect(isServiceError(err)).toBe(true);
      if (isServiceError(err)) {
        expect(err.statusCode).toBe(400);
      }
    }
  });

  it("3. Routes routine query to fastCoach model", async () => {
    const res = await aiService.executeChat(TEST_USER_ID, {
      message: "Bugün hangi derse çalışmalıyım?",
    });

    expect(res.content).toBeDefined();
    expect(res.model).toBe("mock-fast-coach");
    expect(res.invocations?.length).toBe(1);
    expect(res.invocations?.[0].role).toBe("fastCoach");
  });

  it("4. Routes analytical/planning query to deepReasoning + critic pipeline", async () => {
    const res = await aiService.executeChat(TEST_USER_ID, {
      message: "Haftalık KPSS ders çalışma programı ve net artırma stratejisi hazırla.",
    });

    expect(res.content).toBeDefined();
    expect(res.invocations?.length).toBeGreaterThanOrEqual(2);
    const roles = res.invocations?.map((i) => i.role);
    expect(roles).toContain("deepReasoning");
    expect(roles).toContain("critic");
  });

  it("5. Routes image query to multimodal vision provider", async () => {
    const sampleDataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

    const res = await aiService.executeChat(TEST_USER_ID, {
      message: "Bu soruyu çözer misin?",
      imageDataUrl: sampleDataUrl,
    });

    expect(res.content).toContain("Görsel incelendi");
    expect(res.invocations?.[0].role).toBe("vision");
  });

  it("6. Rejects unsafe prompt via safety provider", async () => {
    // Custom safety provider that flags unsafe
    const strictSafetyBundle: ProviderBundle = {
      ...bundle,
      safetyProvider: {
        provider: "fake_safety",
        model: "fake-safety-v1",
        capability: "safety",
        checkSafety: async () => ({ safe: false, categories: { flagged: true } }),
      },
    };

    const strictService = new StandaloneAiService(strictSafetyBundle);

    try {
      await strictService.executeChat(TEST_USER_ID, {
        message: "Zararlı içerik testi",
      });
      expect.unreachable("Should have rejected unsafe input");
    } catch (err) {
      expect(isServiceError(err)).toBe(true);
      if (isServiceError(err)) {
        expect(err.statusCode).toBe(400);
        expect(err.message).toContain("topluluk kurallarına");
      }
    }
  });

  it("7. Streams tokens via onToken callback and accumulates final response", async () => {
    const tokens: string[] = [];

    const res = await aiService.executeChat(
      TEST_USER_ID,
      { message: "Bugün ne yapmalıyım?" },
      (delta) => tokens.push(delta)
    );

    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.join("")).toBe(res.content);
  });
});
