import { describe, expect, it } from "vitest";
import { routeAiCoachRequest } from "../router";

/**
 * AI-COACH-MULTI-MODEL-A — AiModelRouter birim testleri.
 * Saf fonksiyon, I/O yok — hiçbir NVIDIA çağrısı yapılmaz.
 */
describe("routeAiCoachRequest", () => {
  it("(1) rutin bir soru varsayılan hızlı modele (Lightning) yönlenir", () => {
    const decision = routeAiCoachRequest({ message: "Bugün ne çalışmalıyım?", hasImage: false });
    expect(decision.route).toBe("fast");
    expect(decision.primaryRole).toBe("fastCoach");
    expect(decision.criticRole).toBeUndefined();
  });

  it("(2/3) yüksek etkili, çok faktörlü planlama isteği Ultra + DeepSeek eleştiri hattına yönlenir", () => {
    const decision = routeAiCoachRequest({
      message:
        "Son üç denememi, yanlışlarımı ve tekrar kuyruğumu analiz edip gelecek haftayı planla.",
      hasImage: false,
    });
    expect(decision.route).toBe("deep_with_critic");
    expect(decision.primaryRole).toBe("deepReasoning");
    expect(decision.criticRole).toBe("critic");
  });

  it("(4) basit bir soru DeepSeek eleştiri hattını TETİKLEMEZ", () => {
    const decision = routeAiCoachRequest({ message: "Matematik'te türev nedir?", hasImage: false });
    expect(decision.route).not.toBe("deep_with_critic");
    expect(decision.criticRole).toBeUndefined();
  });

  it("tek boyutlu bir analiz isteği yalnızca Ultra'ya gider (eleştiri hattı olmadan)", () => {
    const decision = routeAiCoachRequest({
      message: "Matematik performansımı detaylı analiz eder misin?",
      hasImage: false,
    });
    expect(decision.route).toBe("deep");
    expect(decision.primaryRole).toBe("deepReasoning");
    expect(decision.criticRole).toBeUndefined();
  });

  it("sınav stratejisi isteği doğrudan eleştiri hattına gider", () => {
    const decision = routeAiCoachRequest({ message: "KPSS için sınav stratejisi öner.", hasImage: false });
    expect(decision.route).toBe("deep_with_critic");
  });

  it("(6) fotoğraf eki varsa mesaj içeriğinden bağımsız olarak vision rotasına gider", () => {
    const decision = routeAiCoachRequest({ message: "Bu soruyu çözer misin?", hasImage: true });
    expect(decision.route).toBe("vision");
    expect(decision.primaryRole).toBe("vision");
  });

  it("fotoğraf varsa planlama sinyalleri OLSA BİLE vision rotası önceliklidir", () => {
    const decision = routeAiCoachRequest({
      message: "Denemelerimi ve yanlışlarımı analiz edip haftalık plan yap.",
      hasImage: true,
    });
    expect(decision.route).toBe("vision");
  });

  it("uzun/karmaşık serbest metin, anahtar kelime olmasa bile derin rotaya eğilim gösterir", () => {
    const longMessage = "a".repeat(250);
    const decision = routeAiCoachRequest({ message: longMessage, hasImage: false });
    expect(decision.route).toBe("deep");
  });
});
