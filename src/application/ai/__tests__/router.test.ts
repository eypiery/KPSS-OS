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

  it("(2/3) yüksek etkili, çok faktörlü planlama isteği Ultra + eleştirmen hattına yönlenir", () => {
    const decision = routeAiCoachRequest({
      message:
        "Son üç denememi, yanlışlarımı ve tekrar kuyruğumu analiz edip gelecek haftayı planla.",
      hasImage: false,
    });
    expect(decision.route).toBe("deep_with_critic");
    expect(decision.primaryRole).toBe("deepReasoning");
    expect(decision.criticRole).toBe("critic");
  });

  it("(4) basit bir soru eleştiri hattını TETİKLEMEZ", () => {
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

/**
 * AI-COACH-POLISH-A — gerçek tarayıcı QA'da bulunan doğal dil yönlendirme
 * boşluğu: "hafta" kökünün çekimli biçimleri (haftayı, haftaya, haftalık...)
 * PLANNING_SIGNALS'daki tam öbeklerle eşleşmiyordu. Bu blok, kök-tabanlı
 * `mentionsWeeklyPlanningIntent` düzeltmesini doğrudan doğrular.
 */
describe("routeAiCoachRequest — doğal dil haftalık planlama (AI-COACH-POLISH-A)", () => {
  it("'Son çalışma durumuma göre bu haftayı nasıl planlamalıyım?' → en az deep (gerçek QA bulgusu)", () => {
    const decision = routeAiCoachRequest({
      message: "Son çalışma durumuma göre bu haftayı nasıl planlamalıyım?",
      hasImage: false,
    });
    expect(["deep", "deep_with_critic"]).toContain(decision.route);
    expect(decision.primaryRole).toBe("deepReasoning");
  });

  it("'Bu hafta için çalışma planı yap.' → deep", () => {
    const decision = routeAiCoachRequest({ message: "Bu hafta için çalışma planı yap.", hasImage: false });
    expect(["deep", "deep_with_critic"]).toContain(decision.route);
  });

  it("'Gelecek haftayı planla' → deep", () => {
    const decision = routeAiCoachRequest({ message: "Gelecek haftayı planla", hasImage: false });
    expect(["deep", "deep_with_critic"]).toContain(decision.route);
  });

  it("'Denemelerime göre haftalık program çıkar' → deep", () => {
    const decision = routeAiCoachRequest({
      message: "Denemelerime göre haftalık program çıkar",
      hasImage: false,
    });
    expect(["deep", "deep_with_critic"]).toContain(decision.route);
  });

  it("'Son üç denememi, yanlışlarımı ve tekrar kuyruğumu analiz edip gelecek haftayı planla.' → deep_with_critic", () => {
    const decision = routeAiCoachRequest({
      message: "Son üç denememi, yanlışlarımı ve tekrar kuyruğumu analiz edip gelecek haftayı planla.",
      hasImage: false,
    });
    expect(decision.route).toBe("deep_with_critic");
  });

  it("'Bugün ne çalışayım?' rutin sorusu hızlı kalır (aşırı-yönlendirme YOK)", () => {
    const decision = routeAiCoachRequest({ message: "Bugün ne çalışayım?", hasImage: false });
    expect(decision.route).toBe("fast");
  });

  it("'Şimdi hangi derse başlayayım?' rutin sorusu hızlı kalır", () => {
    const decision = routeAiCoachRequest({ message: "Şimdi hangi derse başlayayım?", hasImage: false });
    expect(decision.route).toBe("fast");
  });

  it("'Türkçe paragraf nasıl geliştirilir?' rutin sorusu hızlı kalır", () => {
    const decision = routeAiCoachRequest({ message: "Türkçe paragraf nasıl geliştirilir?", hasImage: false });
    expect(decision.route).toBe("fast");
  });

  it("'Paragraf netimi nasıl artırırım?' rutin sorusu hızlı kalır", () => {
    const decision = routeAiCoachRequest({ message: "Paragraf netimi nasıl artırırım?", hasImage: false });
    expect(decision.route).toBe("fast");
  });

  it("yalnızca 'hafta' geçmesi (planlama fiili OLMADAN) yanlış pozitif ÜRETMEZ", () => {
    const decision = routeAiCoachRequest({ message: "Bu hafta nasıl geçti, değerlendirir misin?", hasImage: false });
    expect(decision.route).toBe("fast");
  });

  it("yalnızca 'plan' geçmesi ('hafta' OLMADAN) tek başına derin rotaya zorlamaz", () => {
    const decision = routeAiCoachRequest({ message: "Planım nasıl görünüyor?", hasImage: false });
    expect(decision.route).toBe("fast");
  });
});
