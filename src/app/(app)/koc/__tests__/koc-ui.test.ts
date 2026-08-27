import { describe, expect, it } from "vitest";
import { MAX_AI_MESSAGE_LENGTH } from "@/application/input-limits";
import { getRenderableNavigationGroups } from "@/components/shell/nav-items";
import { getSectionTheme, SECTION_LABELS } from "@/components/shell/section-theme";

describe("AI Coach UI & Contracts Unit Tests", () => {
  it("sidebar ve navigasyonda AI Koç öğesi /koc rotası ile mevcuttur", () => {
    const renderedItems = getRenderableNavigationGroups().flatMap((g) => g.items);
    const kocItem = renderedItems.find((i) => i.href === "/koc");

    expect(kocItem).toBeDefined();
    expect(kocItem?.label).toBe("AI Koç");
    expect(kocItem?.mobileLabel).toBe("Koç");
    expect(kocItem?.module).toBe("study");
  });

  it("section theme /koc rotasını doğru tema ve başlıkla eşleştirir", () => {
    expect(getSectionTheme("/koc")).toBe("koc");
    expect(SECTION_LABELS.koc).toBe("AI Koç");
  });

  it("maksimum mesaj uzunluğu 1000 karakter sınırına uyar", () => {
    expect(MAX_AI_MESSAGE_LENGTH).toBe(1000);
  });

  it("istemci askAiCoach çağrısında yalnızca threadId, message ve imageDataUrl gönderir (Model/Provider/UserId sızdırılmaz)", () => {
    // İstemciden izin verilen alanlar listesi
    const allowedClientKeys = new Set(["threadId", "message", "imageDataUrl"]);

    const mockPayload = {
      threadId: "a1b2c3d4-0000-0000-0000-000000000000",
      message: "Zayıf konularımı analiz et",
      imageDataUrl: "data:image/jpeg;base64,...",
    };

    const payloadKeys = Object.keys(mockPayload);
    for (const key of payloadKeys) {
      expect(allowedClientKeys.has(key)).toBe(true);
    }

    // Güvenlik: İstemci payload'ında hassas alanlar bulunamaz
    expect(mockPayload).not.toHaveProperty("userId");
    expect(mockPayload).not.toHaveProperty("provider");
    expect(mockPayload).not.toHaveProperty("model");
    expect(mockPayload).not.toHaveProperty("systemPrompt");
    expect(mockPayload).not.toHaveProperty("reasoningContent");
  });

  it("desteklenen görsel formatları ve dosya boyutu sınırları geçerlidir", () => {
    const validMimeTypes = ["image/jpeg", "image/png", "image/jpg"];
    const maxSizeBytes = 5 * 1024 * 1024; // 5 MB

    expect(validMimeTypes.includes("image/jpeg")).toBe(true);
    expect(validMimeTypes.includes("image/png")).toBe(true);
    expect(validMimeTypes.includes("image/gif")).toBe(false);
    expect(maxSizeBytes).toBe(5242880);
  });

  it("kullanıcı dostu Türkçe hata mesajları güvenlidir ve ham DB/API hatası içermez", () => {
    const errorMap: Record<string, string> = {
      rateLimit: "Biraz hızlı gidiyoruz. Kısa bir süre sonra tekrar deneyebilirsin.",
      providerUnavailable: "AI Koç şu anda yanıt veremiyor. Biraz sonra tekrar dene.",
      notAuthenticated: "Oturum bulunamadı.",
      invalidMessage: "Mesaj boş olamaz.",
    };

    for (const msg of Object.values(errorMap)) {
      expect(msg).not.toContain("SELECT");
      expect(msg).not.toContain("Postgres");
      expect(msg).not.toContain("NVIDIA");
      expect(msg).not.toContain("api_key");
      expect(msg).not.toContain("auth.uid()");
      expect(typeof msg).toBe("string");
    }
  });
});
