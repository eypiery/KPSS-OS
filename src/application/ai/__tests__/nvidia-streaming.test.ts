import { describe, expect, it, vi } from "vitest";
import { AiProviderInvalidResponseError, AiRateLimitedError } from "../errors";
import { NvidiaNimProvider } from "@/lib/ai/nvidia-nim-provider";

/**
 * AI-COACH-LATENCY-A §7/§12 — NVIDIA SSE akış tüketiminin çevrimdışı,
 * gerçek ağ çağrısı YAPMAYAN doğrulaması. Odak noktaları:
 *   - `delta.content` parçaları `onToken`e ULAŞIR.
 *   - `delta.reasoning_content`/`delta.reasoning` `onToken`e ASLA ULAŞMAZ
 *     (yalnızca dönüş değerinin tanılama alanında biriktirilir).
 *   - Bozuk tek bir SSE parçası tüm akışı düşürmez.
 *   - Sağlayıcı seviyesindeki `defaultMaxTokens` akış isteğine de uygulanır.
 *   - Hata normalizasyonu akışsız yol ile AYNIDIR (paylaşılan kod yolu).
 */

function sseEvent(payload: unknown): string {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

function makeStreamResponse(rawText: string, opts: { ok?: boolean; status?: number } = {}) {
  const encoder = new TextEncoder();
  let sent = false;
  return {
    ok: opts.ok ?? true,
    status: opts.status ?? 200,
    body: {
      getReader() {
        return {
          async read() {
            if (sent) return { done: true, value: undefined };
            sent = true;
            return { done: false, value: encoder.encode(rawText) };
          },
          releaseLock() {},
        };
      },
    },
  };
}

describe("streamNvidiaChatCompletion (NvidiaNimProvider.generateTextStream) üzerinden", () => {
  it("(1) yalnızca `delta.content` parçaları `onToken`e iletilir — `reasoning_content` ASLA iletilmez", async () => {
    const raw =
      sseEvent({ choices: [{ delta: { reasoning_content: "önce düşünüyorum..." } }] }) +
      sseEvent({ choices: [{ delta: { content: "Bugün " } }] }) +
      sseEvent({ choices: [{ delta: { content: "Türkçe " } }] }) +
      sseEvent({ choices: [{ delta: { reasoning: "biraz daha düşünme" } }] }) +
      sseEvent({ choices: [{ delta: { content: "tekrarı yap." } }] }) +
      "data: [DONE]\n\n";

    global.fetch = vi.fn().mockResolvedValue(makeStreamResponse(raw)) as unknown as typeof fetch;

    const provider = new NvidiaNimProvider({ apiKey: "nvapi-test-key" });
    const received: string[] = [];
    const response = await provider.generateTextStream(
      { systemPrompt: "sys", messages: [{ role: "user", content: "test" }] },
      (delta) => received.push(delta),
    );

    expect(received).toEqual(["Bugün ", "Türkçe ", "tekrarı yap."]);
    expect(received.join("")).not.toContain("düşünüyorum");
    expect(received.join("")).not.toContain("düşünme");
    expect(response.content).toBe("Bugün Türkçe tekrarı yap.");
    // Muhakeme yalnızca TANILAMA alanında saklanır — kullanıcıya akıştan ASLA sızmaz.
    expect(response.reasoningContent).toContain("önce düşünüyorum");
    expect(response.reasoningContent).toContain("biraz daha düşünme");
  });

  it("(2) bozuk tek bir SSE parçası tüm akışı DÜŞÜRMEZ", async () => {
    const raw =
      sseEvent({ choices: [{ delta: { content: "Merhaba " } }] }) +
      "data: {bozuk-json-parcasi\n\n" +
      sseEvent({ choices: [{ delta: { content: "dünya." } }] }) +
      "data: [DONE]\n\n";

    global.fetch = vi.fn().mockResolvedValue(makeStreamResponse(raw)) as unknown as typeof fetch;

    const provider = new NvidiaNimProvider({ apiKey: "nvapi-test-key" });
    const received: string[] = [];
    const response = await provider.generateTextStream(
      { systemPrompt: "sys", messages: [{ role: "user", content: "test" }] },
      (delta) => received.push(delta),
    );

    expect(response.content).toBe("Merhaba dünya.");
    expect(received).toEqual(["Merhaba ", "dünya."]);
  });

  it("(3) akış bitiminde `stream_options.include_usage` ile gelen kullanım verisi çıkarılır", async () => {
    const raw =
      sseEvent({ choices: [{ delta: { content: "Kısa yanıt." } }] }) +
      sseEvent({ usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 }, choices: [] }) +
      "data: [DONE]\n\n";

    global.fetch = vi.fn().mockResolvedValue(makeStreamResponse(raw)) as unknown as typeof fetch;

    const provider = new NvidiaNimProvider({ apiKey: "nvapi-test-key" });
    const response = await provider.generateTextStream(
      { systemPrompt: "sys", messages: [{ role: "user", content: "test" }] },
      () => {},
    );

    expect(response.usage).toEqual({ inputTokens: 100, outputTokens: 20, totalTokens: 120 });
  });

  it("(4) hiç içerik parçası gelmezse AiProviderInvalidResponseError fırlatır", async () => {
    const raw = sseEvent({ choices: [{ delta: {} }] }) + "data: [DONE]\n\n";
    global.fetch = vi.fn().mockResolvedValue(makeStreamResponse(raw)) as unknown as typeof fetch;

    const provider = new NvidiaNimProvider({ apiKey: "nvapi-test-key" });
    await expect(
      provider.generateTextStream({ systemPrompt: "sys", messages: [{ role: "user", content: "test" }] }, () => {}),
    ).rejects.toThrow(AiProviderInvalidResponseError);
  });

  it("(5) HTTP durum kodu hataları akışsız yolla AYNI şekilde normalize edilir (429 → AiRateLimitedError)", async () => {
    global.fetch = vi.fn().mockResolvedValue(makeStreamResponse("", { ok: false, status: 429 })) as unknown as typeof fetch;

    const provider = new NvidiaNimProvider({ apiKey: "nvapi-test-key" });
    await expect(
      provider.generateTextStream({ systemPrompt: "sys", messages: [{ role: "user", content: "test" }] }, () => {}),
    ).rejects.toThrow(AiRateLimitedError);
  });

  it("(6) `response.body` yoksa AiProviderUnavailableError yerine güvenli bir hata normalize eder", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, body: null }) as unknown as typeof fetch;

    const provider = new NvidiaNimProvider({ apiKey: "nvapi-test-key" });
    await expect(
      provider.generateTextStream({ systemPrompt: "sys", messages: [{ role: "user", content: "test" }] }, () => {}),
    ).rejects.toThrow(AiProviderInvalidResponseError);
  });

  it("(7/§5) rol-bazlı `defaultMaxTokens` akış isteğine de uygulanır; `input.maxTokens` verildiğinde SUNUCU-taraflı override eder", async () => {
    let capturedBody: Record<string, unknown> | undefined;
    global.fetch = vi.fn().mockImplementation((_url: string, init: RequestInit) => {
      capturedBody = JSON.parse(init.body as string);
      return Promise.resolve(makeStreamResponse(sseEvent({ choices: [{ delta: { content: "ok" } }] }) + "data: [DONE]\n\n"));
    }) as unknown as typeof fetch;

    const provider = new NvidiaNimProvider({ apiKey: "nvapi-test-key", defaultMaxTokens: 512 });
    await provider.generateTextStream({ systemPrompt: "sys", messages: [{ role: "user", content: "test" }] }, () => {});
    expect(capturedBody?.max_tokens).toBe(512);

    await provider.generateTextStream(
      { systemPrompt: "sys", messages: [{ role: "user", content: "test" }], maxTokens: 1024 },
      () => {},
    );
    expect(capturedBody?.max_tokens).toBe(1024);
  });
});
