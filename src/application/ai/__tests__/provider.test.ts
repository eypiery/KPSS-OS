import { describe, expect, it, vi } from "vitest";
import {
  AiProviderInvalidResponseError,
  AiProviderNotConfiguredError,
  AiProviderTimeoutError,
  AiProviderUnavailableError,
  AiRateLimitedError,
} from "../errors";
import { FakeAiProvider } from "@/lib/ai/fake-ai-provider";
import { NvidiaNimProvider } from "@/lib/ai/nvidia-nim-provider";

describe("AI Provider Unit Tests", () => {
  describe("FakeAiProvider", () => {
    it("deterministik varsayılan yanıtı döner", async () => {
      const provider = new FakeAiProvider();
      const response = await provider.generateText({
        systemPrompt: "Test sistem istemi",
        messages: [{ role: "user", content: "Bugün ne çalışayım?" }],
      });

      expect(response.provider).toBe("fake");
      expect(response.model).toBe("fake-nemotron-30b");
      expect(response.content).toContain("Merhaba! KPSS");
      expect(response.usage?.totalTokens).toBe(235);
      expect(provider.calls).toHaveLength(1);
      expect(provider.calls[0].systemPrompt).toBe("Test sistem istemi");
    });

    it("özel yanıt ve token kullanımını destekler", async () => {
      const provider = new FakeAiProvider({
        defaultResponse: "Özel koç yanıtı.",
        simulatedTokens: { inputTokens: 50, outputTokens: 25, totalTokens: 75 },
      });

      const response = await provider.generateText({
        systemPrompt: "sys",
        messages: [{ role: "user", content: "test" }],
      });

      expect(response.content).toBe("Özel koç yanıtı.");
      expect(response.usage?.inputTokens).toBe(50);
      expect(response.usage?.outputTokens).toBe(25);
      expect(response.usage?.totalTokens).toBe(75);
    });

    it("simüle edilen hatayı fırlatır", async () => {
      const provider = new FakeAiProvider({
        simulatedError: new AiProviderTimeoutError(),
      });

      await expect(
        provider.generateText({
          systemPrompt: "sys",
          messages: [{ role: "user", content: "test" }],
        }),
      ).rejects.toThrow(AiProviderTimeoutError);
    });
  });

  describe("NvidiaNimProvider", () => {
    it("API anahtarı eksik olduğunda AiProviderNotConfiguredError fırlatır", async () => {
      const provider = new NvidiaNimProvider({ apiKey: "" });

      await expect(
        provider.generateText({
          systemPrompt: "sys",
          messages: [{ role: "user", content: "test" }],
        }),
      ).rejects.toThrow(AiProviderNotConfiguredError);
    });

    it("401 / 403 durum kodunu AiProviderNotConfiguredError'a normalize eder", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      const provider = new NvidiaNimProvider({ apiKey: "nvapi-test-key" });

      await expect(
        provider.generateText({
          systemPrompt: "sys",
          messages: [{ role: "user", content: "test" }],
        }),
      ).rejects.toThrow(AiProviderNotConfiguredError);
    });

    it("429 durum kodunu AiRateLimitedError'a normalize eder", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      const provider = new NvidiaNimProvider({ apiKey: "nvapi-test-key" });

      await expect(
        provider.generateText({
          systemPrompt: "sys",
          messages: [{ role: "user", content: "test" }],
        }),
      ).rejects.toThrow(AiRateLimitedError);
    });

    it("500 / 503 durum kodunu AiProviderUnavailableError'a normalize eder", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      const provider = new NvidiaNimProvider({ apiKey: "nvapi-test-key" });

      await expect(
        provider.generateText({
          systemPrompt: "sys",
          messages: [{ role: "user", content: "test" }],
        }),
      ).rejects.toThrow(AiProviderUnavailableError);
    });

    it("zaman aşımını AiProviderTimeoutError'a normalize eder", async () => {
      const mockFetch = vi.fn().mockImplementation(() => {
        const error = new Error("The operation was aborted");
        error.name = "AbortError";
        return Promise.reject(error);
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      const provider = new NvidiaNimProvider({ apiKey: "nvapi-test-key" });

      await expect(
        provider.generateText({
          systemPrompt: "sys",
          messages: [{ role: "user", content: "test" }],
        }),
      ).rejects.toThrow(AiProviderTimeoutError);
    });

    it("bozuk veya geçersiz JSON yanıtında AiProviderInvalidResponseError fırlatır", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ choices: [] }),
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      const provider = new NvidiaNimProvider({ apiKey: "nvapi-test-key" });

      await expect(
        provider.generateText({
          systemPrompt: "sys",
          messages: [{ role: "user", content: "test" }],
        }),
      ).rejects.toThrow(AiProviderInvalidResponseError);
    });

    it("başarılı OpenAI-uyumlu yanıttan içeriği ve kullanım tokenlarını çıkarır", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                role: "assistant",
                content: "Bugün Tarih tekrarı yap.",
              },
            },
          ],
          usage: {
            prompt_tokens: 120,
            completion_tokens: 45,
            total_tokens: 165,
          },
        }),
      });
      global.fetch = mockFetch as unknown as typeof fetch;

      const provider = new NvidiaNimProvider({ apiKey: "nvapi-test-key" });
      const response = await provider.generateText({
        systemPrompt: "sys",
        messages: [{ role: "user", content: "test" }],
      });

      expect(response.content).toBe("Bugün Tarih tekrarı yap.");
      expect(response.provider).toBe("nvidia_nim");
      expect(response.model).toBe("nvidia/nemotron-3.5-lightning-30b-a3b");
      expect(response.usage?.inputTokens).toBe(120);
      expect(response.usage?.outputTokens).toBe(45);
      expect(response.usage?.totalTokens).toBe(165);
    });
  });
});
