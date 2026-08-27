import { describe, expect, it } from "vitest";
import { FakeAiProvider } from "@/lib/ai/fake-ai-provider";
import { runCriticPipeline } from "../critic-pipeline";
import { AiProviderTimeoutError } from "../errors";

const candidate = {
  content: "Bu hafta Matematik Problemler'e ağırlık ver.",
  provider: "fake",
  model: "fake-ultra",
  latencyMs: 10,
  usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
};

/**
 * AI-COACH-MULTI-MODEL-A — Eleştiri (critic) hattı testleri.
 * Tümü FakeAiProvider ile — hiçbir gerçek Ultra/eleştirmen/Lightning çağrısı yapılmaz.
 */
describe("runCriticPipeline", () => {
  it("eleştiri + sentez başarılıysa TEK, birleştirilmiş bir nihai yanıt döner (en fazla 2 ek çağrı)", async () => {
    const critic = new FakeAiProvider({ defaultResponse: "Belirgin bir sorun yok.", modelName: "fake-gpt-oss" });
    const synthesis = new FakeAiProvider({ defaultResponse: "Nihai birleştirilmiş yanıt.", modelName: "fake-lightning" });

    const result = await runCriticPipeline({
      studentQuestion: "Bu hafta ne çalışmalıyım?",
      candidate,
      criticProvider: critic,
      synthesisProvider: synthesis,
    });

    expect(critic.calls).toHaveLength(1);
    expect(synthesis.calls).toHaveLength(1);
    expect(result.criticApplied).toBe(true);
    expect(result.content).toBe("Nihai birleştirilmiş yanıt.");
    expect(result.invocations).toHaveLength(2);
    expect(result.invocations[0].role).toBe("critic");
    expect(result.invocations[1].role).toBe("fastCoach");
    expect(result.invocations.every((inv) => inv.status === "success")).toBe(true);
  });

  it("(10) eleştirmen (critic) kullanılamıyorsa güvenli aday yanıt OLDUĞU GİBİ döner", async () => {
    const critic = new FakeAiProvider({ simulatedError: new AiProviderTimeoutError() });
    const synthesis = new FakeAiProvider({ defaultResponse: "kullanılmamalı" });

    const result = await runCriticPipeline({
      studentQuestion: "Bu hafta ne çalışmalıyım?",
      candidate,
      criticProvider: critic,
      synthesisProvider: synthesis,
    });

    expect(result.criticApplied).toBe(false);
    expect(result.content).toBe(candidate.content);
    expect(synthesis.calls).toHaveLength(0); // sentez hiç çağrılmadı
    expect(result.invocations).toHaveLength(1);
    expect(result.invocations[0].status).toBe("timeout");
  });

  it("sentez başarısız olursa aday yanıt (zaten eleştirilmiş) döner — kullanıcı asla yanıtsız kalmaz", async () => {
    const critic = new FakeAiProvider({ defaultResponse: "Belirgin bir sorun yok." });
    const synthesis = new FakeAiProvider({ simulatedError: new Error("network down") });

    const result = await runCriticPipeline({
      studentQuestion: "Bu hafta ne çalışmalıyım?",
      candidate,
      criticProvider: critic,
      synthesisProvider: synthesis,
    });

    expect(result.criticApplied).toBe(true);
    expect(result.content).toBe(candidate.content);
    expect(result.invocations).toHaveLength(2);
    expect(result.invocations[1].status).toBe("provider_error");
  });

  it("(5) eleştirmen/sentez yanıtlarındaki reasoning_content nihai kullanıcı içeriğine ASLA sızmaz", async () => {
    const critic = new FakeAiProvider({
      defaultResponse: "Belirgin bir sorun yok.",
      reasoningContent: "GİZLİ eleştirmen düşünce izi — kullanıcı bunu asla görmemeli.",
    });
    const synthesis = new FakeAiProvider({
      defaultResponse: "Nihai birleştirilmiş yanıt.",
      reasoningContent: "GİZLİ sentez düşünce izi — kullanıcı bunu asla görmemeli.",
    });

    const result = await runCriticPipeline({
      studentQuestion: "Bu hafta ne çalışmalıyım?",
      candidate,
      criticProvider: critic,
      synthesisProvider: synthesis,
    });

    expect(result.content).toBe("Nihai birleştirilmiş yanıt.");
    expect(result.content).not.toContain("GİZLİ");
    expect(JSON.stringify(result)).not.toContain("GİZLİ");
  });

  it("(12) her adım TAM OLARAK bir kez denenir — hiçbir koşulda tekrar/yeniden deneme yoktur", async () => {
    const critic = new FakeAiProvider({ defaultResponse: "ok" });
    const synthesis = new FakeAiProvider({ defaultResponse: "ok" });

    await runCriticPipeline({
      studentQuestion: "soru",
      candidate,
      criticProvider: critic,
      synthesisProvider: synthesis,
    });

    expect(critic.calls.length).toBeLessThanOrEqual(1);
    expect(synthesis.calls.length).toBeLessThanOrEqual(1);
  });
});
