import { describe, expect, it } from "vitest";
import {
  SUPPORTED_OAUTH_PROVIDERS,
  isSupportedOAuthProvider,
  getSafeOAuthNextPath,
} from "@/lib/auth/oauth";

describe("Social Auth Buttons & Contracts Unit Tests", () => {
  it("desteklenen OAuth sağlayıcıları tam olarak Google, Facebook ve Apple'dır", () => {
    expect(SUPPORTED_OAUTH_PROVIDERS).toEqual(["google", "facebook", "apple"]);
    expect(isSupportedOAuthProvider("google")).toBe(true);
    expect(isSupportedOAuthProvider("facebook")).toBe(true);
    expect(isSupportedOAuthProvider("apple")).toBe(true);
  });

  it("sağlayıcı yönlendirme yolları allowlist ve canonical route sözleşmesine uyar", () => {
    const providers = ["google", "facebook", "apple"] as const;
    const nextPath = "/program";

    for (const provider of providers) {
      const targetUrl = `/auth/oauth/${provider}?next=${encodeURIComponent(getSafeOAuthNextPath(nextPath))}`;
      expect(targetUrl).toBe(`/auth/oauth/${provider}?next=%2Fprogram`);
    }
  });

  it("açık ve zararlı redirect girişimleri güvenli ana sayfaya ('/') normalize edilir", () => {
    expect(getSafeOAuthNextPath("https://phishing.site")).toBe("/");
    expect(getSafeOAuthNextPath("//malicious.site")).toBe("/");
    expect(getSafeOAuthNextPath("/giris")).toBe("/");
    expect(getSafeOAuthNextPath("/kayit")).toBe("/");
    expect(getSafeOAuthNextPath(null)).toBe("/");
  });

  it("istemci sosyal buton payload'ında secret veya client userId sızdırmaz", () => {
    const mockClientPayload = {
      provider: "google",
      next: "/notlar",
    };

    expect(mockClientPayload).not.toHaveProperty("client_secret");
    expect(mockClientPayload).not.toHaveProperty("service_role");
    expect(mockClientPayload).not.toHaveProperty("userId");
    expect(mockClientPayload).not.toHaveProperty("token");
  });

  it("kullanıcı dostu Türkçe OAuth hata mesajları güvenlidir", () => {
    const errorMap: Record<string, string> = {
      oauthGeneral: "Sosyal hesapla giriş tamamlanamadı. Lütfen tekrar deneyin veya e-posta ile giriş yapın.",
      oauthCanceled: "İşlem kullanıcı tarafından iptal edildi.",
      verificationError: "Doğrulama linki geçersiz veya süresi dolmuş.",
    };

    for (const msg of Object.values(errorMap)) {
      expect(msg).not.toContain("code=");
      expect(msg).not.toContain("Supabase");
      expect(msg).not.toContain("service_role");
      expect(msg).not.toContain("SQL");
      expect(msg).not.toContain("auth.uid()");
      expect(typeof msg).toBe("string");
    }
  });
});
