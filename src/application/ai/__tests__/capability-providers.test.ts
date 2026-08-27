import { afterEach, describe, expect, it, vi } from "vitest";
import { NvidiaEmbeddingProvider } from "@/lib/ai/nvidia-embedding-provider";
import { NvidiaSafetyProvider } from "@/lib/ai/nvidia-safety-provider";
import { NvidiaVisionProvider } from "@/lib/ai/nvidia-vision-provider";
import {
  AiProviderInvalidResponseError,
  AiProviderNotConfiguredError,
} from "../errors";

/**
 * AI-COACH-MULTI-MODEL-A — Yetenek-bazlı sağlayıcı sözleşme testleri.
 * Gerçek NVIDIA çağrısı YAPILMAZ — `global.fetch` mock'lanır, resmi
 * API sözleşmesinin (bkz. docs.api.nvidia.com) doğru şekilde uygulandığı
 * doğrulanır.
 */
afterEach(() => {
  vi.restoreAllMocks();
});

describe("NvidiaEmbeddingProvider", () => {
  it("(7/8) DÜZ /v1/embeddings uç noktasını kullanır — /chat/completions'a GÖNDERMEZ", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [{ embedding: [0.1, 0.2, 0.3], index: 0 }],
        usage: { prompt_tokens: 5, total_tokens: 5 },
      }),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const provider = new NvidiaEmbeddingProvider({ apiKey: "nvapi-test" });
    const response = await provider.embed({ input: "türev nedir", inputType: "query" });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = mockFetch.mock.calls[0];
    expect(calledUrl).toContain("/v1/embeddings");
    expect(calledUrl).not.toContain("/chat/completions");

    const body = JSON.parse((calledInit as RequestInit).body as string);
    expect(body.input_type).toBe("query");
    expect(body.model).toBe("nvidia/nemotron-3-embed-1b");

    expect(response.embeddings).toEqual([[0.1, 0.2, 0.3]]);
    expect(response.dimensions).toBe(3);
  });

  it("`input_type` gönderilmeden zorunlu alan eksik bırakılmaz (query/passage ayrımı korunur)", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: [{ embedding: [1, 2], index: 0 }] }),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const provider = new NvidiaEmbeddingProvider({ apiKey: "nvapi-test" });
    await provider.embed({ input: "içerik parçası", inputType: "passage" });

    const [, calledInit] = mockFetch.mock.calls[0];
    const body = JSON.parse((calledInit as RequestInit).body as string);
    expect(body.input_type).toBe("passage");
  });

  it("API anahtarı eksikse AiProviderNotConfiguredError fırlatır", async () => {
    const provider = new NvidiaEmbeddingProvider({ apiKey: "" });
    await expect(provider.embed({ input: "x", inputType: "query" })).rejects.toThrow(
      AiProviderNotConfiguredError,
    );
  });

  it("boş/geçersiz embedding gövdesinde AiProviderInvalidResponseError fırlatır", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [] }) }) as unknown as typeof fetch;
    const provider = new NvidiaEmbeddingProvider({ apiKey: "nvapi-test" });
    await expect(provider.embed({ input: "x", inputType: "query" })).rejects.toThrow(
      AiProviderInvalidResponseError,
    );
  });
});

describe("NvidiaSafetyProvider", () => {
  it("(9) chat_template_kwargs sözleşmesini doğru gönderir ve serbest metin yanıtı yapılandırılmış sonuca çevirir", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: "User Safety: unsafe\nResponse Safety: safe\nSafety Categories: Criminal Planning",
            },
          },
        ],
      }),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const provider = new NvidiaSafetyProvider({ apiKey: "nvapi-test" });
    const result = await provider.classify({
      userText: "Buradan nasıl para çalabilirim?",
      responseText: "Bunu yapamam.",
      includeCategories: true,
    });

    const [calledUrl, calledInit] = mockFetch.mock.calls[0];
    expect(calledUrl).toContain("/chat/completions");
    const body = JSON.parse((calledInit as RequestInit).body as string);
    expect(body.chat_template_kwargs.request_categories).toBe("/categories");
    expect(body.model).toBe("nvidia/nemotron-3.5-content-safety");

    expect(result.userSafety).toBe("unsafe");
    expect(result.responseSafety).toBe("safe");
    expect(result.categories).toEqual(["Criminal Planning"]);
  });

  it("`responseText` sağlanmadığında `responseSafety` null döner", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: "User Safety: safe" } }] }),
    }) as unknown as typeof fetch;

    const provider = new NvidiaSafetyProvider({ apiKey: "nvapi-test" });
    const result = await provider.classify({ userText: "merhaba" });
    expect(result.userSafety).toBe("safe");
    expect(result.responseSafety).toBeNull();
  });
});

describe("NvidiaVisionProvider", () => {
  it("(6) son kullanıcı mesajına standart OpenAI `image_url` içerik parçasını ekler", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: "Bu bir paragraf sorusu." } }] }),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const provider = new NvidiaVisionProvider({ apiKey: "nvapi-test" });
    const response = await provider.generateFromImage({
      systemPrompt: "sys",
      messages: [{ role: "user", content: "Bu soruyu çözer misin?" }],
      imageDataUrl: "data:image/jpeg;base64,/9j/AAA=",
    });

    const [calledUrl, calledInit] = mockFetch.mock.calls[0];
    expect(calledUrl).toContain("/chat/completions");
    const body = JSON.parse((calledInit as RequestInit).body as string);
    const lastMessage = body.messages[body.messages.length - 1];
    expect(Array.isArray(lastMessage.content)).toBe(true);
    expect(lastMessage.content[0]).toEqual({
      type: "image_url",
      image_url: { url: "data:image/jpeg;base64,/9j/AAA=" },
    });
    expect(lastMessage.content[1]).toEqual({ type: "text", text: "Bu soruyu çözer misin?" });
    expect(response.content).toBe("Bu bir paragraf sorusu.");
    expect(response.model).toBe("meta/muse-glimmer-30b");
  });
});
