import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveModelId, resolveTimeoutMs } from "../models";
import { getRoleGenerationConfig } from "@/lib/ai/provider-factory";

/**
 * AI-COACH-NVIDIA-COMPAT-A — role-bazlı zaman aşımı ve resmi
 * `reasoning_effort`/`enable_thinking` yapılandırmasının saf (I/O'suz)
 * doğrulaması. Hiçbir NVIDIA çağrısı yapılmaz.
 */
describe("resolveTimeoutMs — role bazında sınırlı zaman aşımı", () => {
  it("(1) her rol kendi bounded zaman aşımını döner (evrensel 30sn DEĞİL)", () => {
    expect(resolveTimeoutMs("fastCoach")).toBe(30_000);
    expect(resolveTimeoutMs("deepReasoning")).toBe(60_000);
    expect(resolveTimeoutMs("critic")).toBe(90_000);
    expect(resolveTimeoutMs("vision")).toBe(90_000);
    expect(resolveTimeoutMs("embedding")).toBe(90_000);
    expect(resolveTimeoutMs("safety")).toBe(60_000);
  });

  it("hiçbir rol 120 saniyeyi aşmaz (evrensel aşırı-uzatma YOK) ve hiçbiri sonsuz değildir", () => {
    for (const role of ["fastCoach", "deepReasoning", "critic", "vision", "embedding", "safety"] as const) {
      const timeout = resolveTimeoutMs(role);
      expect(timeout).toBeGreaterThan(0);
      expect(timeout).toBeLessThanOrEqual(120_000);
    }
  });
});

describe("getRoleGenerationConfig — resmi reasoning sözleşmesi rol bazında", () => {
  it("(2) fastCoach (Lightning): chat_template_kwargs.enable_thinking=false — rutin yanıt hızlı/düşük token", () => {
    const config = getRoleGenerationConfig("fastCoach");
    expect(config.chatTemplateKwargs).toEqual({ enable_thinking: false });
    expect(config.topLevelExtra).toBeUndefined();
  });

  it("(3) deepReasoning (Ultra): DÜZ reasoning_effort='high' (resmi varsayılan, 'max'a çıkılmaz)", () => {
    const config = getRoleGenerationConfig("deepReasoning");
    expect(config.topLevelExtra).toEqual({ reasoning_effort: "high" });
    expect(config.chatTemplateKwargs).toBeUndefined();
  });

  it("(4) critic (GPT-OSS): DÜZ reasoning_effort='low' — kısa/bağımsız eleştiri, dev bir bütçe gerekmez", () => {
    const config = getRoleGenerationConfig("critic");
    expect(config.topLevelExtra).toEqual({ reasoning_effort: "low" });
    expect(config.topLevelExtra?.reasoning_effort).not.toBe("high");
    expect(config.chatTemplateKwargs).toBeUndefined();
  });

  it("(1) critic rolü openai/gpt-oss-20b'ye çözümlenir (deepseek-ai/deepseek-v4-flash-0731 ARTIK VARSAYILAN DEĞİL)", () => {
    expect(resolveModelId("critic")).toBe("openai/gpt-oss-20b");
    expect(resolveModelId("critic")).not.toBe("deepseek-ai/deepseek-v4-flash-0731");
  });

  it("(11) rol yapılandırması yalnızca sabit sunucu kataloğundan gelir — hiçbir parametre kabul etmez", () => {
    // Fonksiyon imzası TEK bir `role` parametresi alır; istemciden gelen
    // hiçbir istek nesnesi buraya asla ulaşamaz (derleme zamanı garantisi).
    expect(getRoleGenerationConfig.length).toBe(1);
  });
});

describe("AI-COACH-MODEL-STACK-CLOSE-A — RAG/embedding ana koç akışına bağlı DEĞİLDİR", () => {
  it("(8) `coach.ts` embedding sağlayıcısına hiçbir referans içermez — ana koçluk akışı barındırılan embedding kullanılabilirliğine BAĞIMLI DEĞİLDİR", () => {
    const coachSource = readFileSync(join(__dirname, "..", "coach.ts"), "utf-8");
    expect(coachSource).not.toMatch(/embedding/i);
  });
});
