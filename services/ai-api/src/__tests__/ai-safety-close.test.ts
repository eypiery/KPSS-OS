import { describe, it, expect } from "vitest";
import { StandaloneAiService } from "../domain/ai-service.js";
import {
  FakeAiProvider,
  FakeMultimodalProvider,
  FakeSafetyProvider,
} from "../providers/fake-ai-provider.js";
import type { ProviderBundle } from "../providers/provider-factory.js";
import type { SafetyProvider, SafetyCheckResult } from "../domain/types.js";
import { isServiceError } from "@kpss/contracts";

describe("AI-SAFETY-CLOSE-A: Fail-Closed High-Impact Safety Gates & Zero Content Leak", () => {
  const TEST_USER = "verified-sub-user-safe-01";
  const HIGH_IMPACT_MESSAGE = "Haftalık KPSS çalışma programı ve net artırma stratejisi hazırla.";

  const createBaseBundle = (customSafetyProvider?: SafetyProvider): ProviderBundle => ({
    providers: {
      fastCoach: new FakeAiProvider({ model: "mock-fast-coach", responseContent: "Hızlı koç yanıtı" }),
      deepReasoning: new FakeAiProvider({
        model: "mock-deep-reasoning",
        responseContent: "Gizli Aday Yanıt: Çok ayrıntılı strateji taslağı",
      }),
      critic: new FakeAiProvider({
        model: "mock-critic",
        responseContent: "Gizli Eleştirmen Notu: Bu taslakta eksik noktalar var!",
      }),
      vision: new FakeAiProvider({ model: "mock-vision" }),
      embedding: new FakeAiProvider({ model: "mock-embedding" }),
      safety: new FakeAiProvider({ model: "mock-safety" }),
    },
    visionProvider: new FakeMultimodalProvider(),
    safetyProvider: customSafetyProvider ?? new FakeSafetyProvider(),
  });

  it("1. High-impact safety APPROVE: emits approved final answer and streams tokens safely", async () => {
    const bundle = createBaseBundle();
    const service = new StandaloneAiService(bundle);
    const tokens: string[] = [];

    const res = await service.executeChat(
      TEST_USER,
      { message: HIGH_IMPACT_MESSAGE },
      (t) => tokens.push(t)
    );

    expect(res.content).toBeDefined();
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.join("")).toBe(res.content);
    // Verifies critic output never leaked into the emitted response
    expect(res.content).not.toContain("Gizli Eleştirmen Notu");
  });

  it("2. High-impact safety REJECT: candidate answer and critic are NOT emitted; fails closed with 400", async () => {
    // Safety provider approves initial user input but rejects the high-impact candidate answer
    let callCount = 0;
    const rejectingSafetyProvider: SafetyProvider = {
      provider: "mock_safety",
      model: "mock-safety",
      capability: "safety" as const,
      checkSafety: async (_text: string): Promise<SafetyCheckResult> => {
        void _text.length;
        callCount++;
        // First check is user input message (allow), second check is high-impact output (reject)
        if (callCount > 1) {
          return { safe: false, categories: { flagged: true } };
        }
        return { safe: true, categories: { flagged: false } };
      },
    };

    const bundle = createBaseBundle(rejectingSafetyProvider);
    const service = new StandaloneAiService(bundle);
    const tokens: string[] = [];

    try {
      await service.executeChat(
        TEST_USER,
        { message: HIGH_IMPACT_MESSAGE },
        (t) => tokens.push(t)
      );
      expect.unreachable("Should have failed closed on safety rejection");
    } catch (err) {
      expect(isServiceError(err)).toBe(true);
      if (isServiceError(err)) {
        expect(err.statusCode).toBe(400);
        expect(err.message).toContain("pedagojik ve güvenlik kurallarına uygun bulunmadığı için engellendi");
      }
      // ZERO tokens leaked to student
      expect(tokens.length).toBe(0);
    }
  });

  it("3. High-impact safety TIMEOUT: candidate answer is NOT emitted; fails closed with 503", async () => {
    let callCount = 0;
    const timingOutSafetyProvider: SafetyProvider = {
      provider: "mock_safety",
      model: "mock-safety",
      capability: "safety" as const,
      checkSafety: async (_text: string): Promise<SafetyCheckResult> => {
        void _text.length;
        callCount++;
        if (callCount > 1) {
          throw new Error("NVIDIA NIM safety request timed out after 30000ms");
        }
        return { safe: true, categories: { flagged: false } };
      },
    };

    const bundle = createBaseBundle(timingOutSafetyProvider);
    const service = new StandaloneAiService(bundle);
    const tokens: string[] = [];

    try {
      await service.executeChat(
        TEST_USER,
        { message: HIGH_IMPACT_MESSAGE },
        (t) => tokens.push(t)
      );
      expect.unreachable("Should have failed closed on safety timeout");
    } catch (err) {
      expect(isServiceError(err)).toBe(true);
      if (isServiceError(err)) {
        expect(err.statusCode).toBe(503);
        expect(err.message).toContain("Güvenlik onay servisi şu anda yanıt veremiyor");
      }
      // ZERO tokens leaked to student
      expect(tokens.length).toBe(0);
    }
  });

  it("4. High-impact safety provider ERROR (HTTP 500 / network crash): candidate is NOT emitted; fails closed with 503", async () => {
    let callCount = 0;
    const errorSafetyProvider: SafetyProvider = {
      provider: "mock_safety",
      model: "mock-safety",
      capability: "safety" as const,
      checkSafety: async (_text: string): Promise<SafetyCheckResult> => {
        void _text.length;
        callCount++;
        if (callCount > 1) {
          throw new Error("ECONNRESET: Safety provider connection dropped");
        }
        return { safe: true, categories: { flagged: false } };
      },
    };

    const bundle = createBaseBundle(errorSafetyProvider);
    const service = new StandaloneAiService(bundle);
    const tokens: string[] = [];

    try {
      await service.executeChat(
        TEST_USER,
        { message: HIGH_IMPACT_MESSAGE },
        (t) => tokens.push(t)
      );
      expect.unreachable("Should have failed closed on safety error");
    } catch (err) {
      expect(isServiceError(err)).toBe(true);
      if (isServiceError(err)) {
        expect(err.statusCode).toBe(503);
      }
      // ZERO tokens leaked to student
      expect(tokens.length).toBe(0);
    }
  });

  it("5. High-impact malformed safety result: candidate is NOT emitted; fails closed with 503", async () => {
    let callCount = 0;
    const malformedSafetyProvider: SafetyProvider = {
      provider: "mock_safety",
      model: "mock-safety",
      capability: "safety" as const,
      checkSafety: async (_text: string): Promise<SafetyCheckResult> => {
        void _text.length;
        callCount++;
        if (callCount > 1) {
          throw new Error("Malformed safety provider response");
        }
        return { safe: true, categories: { flagged: false } };
      },
    };

    const bundle = createBaseBundle(malformedSafetyProvider);
    const service = new StandaloneAiService(bundle);
    const tokens: string[] = [];

    try {
      await service.executeChat(
        TEST_USER,
        { message: HIGH_IMPACT_MESSAGE },
        (t) => tokens.push(t)
      );
      expect.unreachable("Should have failed closed on malformed safety response");
    } catch (err) {
      expect(isServiceError(err)).toBe(true);
      if (isServiceError(err)) {
        expect(err.statusCode).toBe(503);
      }
      expect(tokens.length).toBe(0);
    }
  });

  it("6. Fast low-risk path preserves proportional safety and low-latency streaming", async () => {
    const bundle = createBaseBundle();
    const service = new StandaloneAiService(bundle);
    const tokens: string[] = [];

    const res = await service.executeChat(
      TEST_USER,
      { message: "Bugün hangi derse çalışmalıyım?" },
      (t) => tokens.push(t)
    );

    expect(res.content).toBeDefined();
    expect(res.model).toBe("mock-fast-coach");
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.join("")).toBe(res.content);
  });
});
