import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { isAuthCallback, isPublicAuthPage, updateSession } from "../middleware";

describe("isPublicAuthPage — saf route classifier", () => {
  it("/giris ve alt yollarını genel-erişimli sayar", () => {
    expect(isPublicAuthPage("/giris")).toBe(true);
    expect(isPublicAuthPage("/giris/")).toBe(true);
  });

  it("/kayit ve alt yollarını genel-erişimli sayar", () => {
    expect(isPublicAuthPage("/kayit")).toBe(true);
    expect(isPublicAuthPage("/kayit/")).toBe(true);
  });

  it("/auth/confirm'ü genel-erişimli SAYMAZ (isAuthCallback'in sorumluluğu)", () => {
    expect(isPublicAuthPage("/auth/confirm")).toBe(false);
  });

  it("korumalı app route'larını genel-erişimli saymaz", () => {
    expect(isPublicAuthPage("/")).toBe(false);
    expect(isPublicAuthPage("/program")).toBe(false);
    expect(isPublicAuthPage("/gunluk")).toBe(false);
  });

  it("boundary hardening — /giris-test veya /kayit-foo gibi çıplak-prefix eşleşen ama alakasız yolları genel-erişimli SAYMAZ", () => {
    expect(isPublicAuthPage("/giris-test")).toBe(false);
    expect(isPublicAuthPage("/kayit-foo")).toBe(false);
    expect(isPublicAuthPage("/girisken")).toBe(false);
  });
});

describe("isAuthCallback — saf route classifier", () => {
  it("/auth/confirm'ü callback sayar", () => {
    expect(isAuthCallback("/auth/confirm")).toBe(true);
  });

  it("OAuth baslangic ve callback route'larini auth callback yuzeyi sayar", () => {
    expect(isAuthCallback("/auth/oauth/google")).toBe(true);
    expect(isAuthCallback("/auth/oauth/facebook")).toBe(true);
    expect(isAuthCallback("/auth/oauth/apple")).toBe(true);
    expect(isAuthCallback("/auth/callback")).toBe(true);
  });

  it("/giris ve /kayit'ı callback SAYMAZ", () => {
    expect(isAuthCallback("/giris")).toBe(false);
    expect(isAuthCallback("/kayit")).toBe(false);
  });

  it("korumalı app route'larını callback saymaz", () => {
    expect(isAuthCallback("/")).toBe(false);
    expect(isAuthCallback("/program")).toBe(false);
  });

  it("boundary hardening — /auth/confirmation gibi çıplak-prefix eşleşen ama alakasız bir yolu callback SAYMAZ", () => {
    expect(isAuthCallback("/auth/confirmation")).toBe(false);
  });
});

/**
 * `updateSession` — gerçek `NextRequest` ile doğrudan çağrılabilir
 * (middleware.ts `next/headers`'ın `cookies()`'i DEĞİL, `request.cookies`'i
 * kullanır — `route.ts`'in aksine gerçek Next.js request-scope'una ihtiyaç
 * duymaz, ampirik olarak doğrulandı). Aşağıdaki testler OTURUMSUZ senaryoyu
 * gerçek (mocksuz) `getClaims()` ile kapsar — proje genelinde `vi.mock`
 * kullanılmıyor (tüm mevcut testler gerçek entegrasyon), bu tutarlılık
 * bilerek korunmuştur. "authenticated" dalı (`isAuthenticated &&
 * isPublicAuthPage → '/'`) küçük, değişmeyen, önceden var olan bir
 * koşuldur (yalnızca GATE'i — `isPublicAuthPage` — bu turda değişti, o da
 * yukarıda ayrıca test edildi); `/auth/confirm`'ün oturum durumundan
 * bağımsız çalıştığı iddiası da koda bakılarak doğrulanabilir: erken-dönüş
 * `getClaims()` çağrılmadan ÖNCE gerçekleşir (bkz. `middleware.ts`), yani
 * hiçbir auth state bu dalı etkileyemez — bu testin oturumsuz kanıtı yeterli.
 */
describe("updateSession — oturumsuz erişim kuralları", () => {
  it("korumalı app route'a oturumsuz erişim /giris'e yönlendirilir", async () => {
    const req = new NextRequest("http://localhost/program");
    const res = await updateSession(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost/giris");
  });

  it("/giris oturumsuz erişime izin verir (yönlendirme yok)", async () => {
    const req = new NextRequest("http://localhost/giris");
    const res = await updateSession(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("/auth/oauth/google oturum durumundan bagimsiz OAuth baslangicina izin verir", async () => {
    const req = new NextRequest("http://localhost/auth/oauth/google?next=/program");
    const res = await updateSession(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("/auth/callback oturum durumundan bagimsiz OAuth callback'e izin verir", async () => {
    const req = new NextRequest("http://localhost/auth/callback?code=abc&next=/program");
    const res = await updateSession(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("/kayit oturumsuz erişime izin verir (yönlendirme yok)", async () => {
    const req = new NextRequest("http://localhost/kayit");
    const res = await updateSession(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("/auth/confirm — getClaims() hiç çağrılmadan, oturum durumundan bağımsız erişime izin verir", async () => {
    const req = new NextRequest("http://localhost/auth/confirm?token_hash=x&type=email");
    const res = await updateSession(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("/api/cron oturum kontrolüne tabi değildir (mevcut davranış, değişmedi)", async () => {
    const req = new NextRequest("http://localhost/api/cron/nightly");
    const res = await updateSession(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("oturumsuz /api/* isteği /giris'e YÖNLENDİRİLMEZ — route kendi 401'ini döndürsün", async () => {
    const req = new NextRequest("http://localhost/api/ai-coach/ask", { method: "POST" });
    const res = await updateSession(req);
    expect(res.status).not.toBe(307);
    expect(res.headers.get("location")).toBeNull();
  });

  it("bilinmeyen bir oturumsuz /api/* rotası da HTML login yönlendirmesi almaz", async () => {
    const req = new NextRequest("http://localhost/api/some/future/route");
    const res = await updateSession(req);
    expect(res.status).not.toBe(307);
    expect(res.headers.get("location")).toBeNull();
  });
});
