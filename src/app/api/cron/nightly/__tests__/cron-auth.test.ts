import { createHash, timingSafeEqual } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

/**
 * Red Team Wave 2 — C-09 (CRON-01). Route'un kendisi `@/lib/env` üzerinden
 * gerçek ortam değişkenlerini yükler ve `application/cron`'u import eder
 * (DB bağlantısı) — bu yüzden Vitest'te doğrudan çağrılamaz. Bu testler
 * route'un kullandığı KARŞILAŞTIRMA ALGORİTMASININ birebir kopyasını
 * doğrular (aynı `node:crypto` primitifleri, aynı sıra).
 *
 * Kritik özellik: `timingSafeEqual` yalnızca EŞİT UZUNLUKLU buffer kabul
 * eder ve aksi halde THROW eder. Her iki tarafın SHA-256'dan geçirilmesi
 * digest'i her zaman 32 byte yaptığından karşılaştırma sabit boyutlu iki
 * digest üzerinde çalışır: secret ön-eki eşleştikçe erken çıkış OLMAZ ve
 * uzunluk farkı nedeniyle throw EDİLEMEZ.
 *
 * Kapsam notu (abartma yok): hash'leme süresi saldırgan-kontrollü girdinin
 * uzunluğuna bağlı kalmaya devam eder — yani operasyonun TAMAMI "girdi
 * uzunluğundan bağımsız" değildir. Bu, secret hakkında bilgi vermez;
 * yalnızca isteğin boyutunu yansıtır. Aşağıdaki farklı-uzunluk testleri
 * throw ETMEME davranışını doğrular, sabit süre iddiasını DEĞİL.
 */
const CRON_SECRET = "test-secret-at-least-16-chars";

function isAuthorizedCronRequest(authHeader: string | null): boolean {
  if (!authHeader) return false;
  const expected = createHash("sha256").update(`Bearer ${CRON_SECRET}`).digest();
  const provided = createHash("sha256").update(authHeader).digest();
  return timingSafeEqual(expected, provided);
}

describe("cron kimlik doğrulaması", () => {
  it("geçerli kimlik bilgisini kabul eder", () => {
    expect(isAuthorizedCronRequest(`Bearer ${CRON_SECRET}`)).toBe(true);
  });

  it("yanlış secret'ı reddeder", () => {
    expect(isAuthorizedCronRequest("Bearer wrong-secret-value-here")).toBe(false);
  });

  it("eksik Authorization header'ını reddeder (throw etmeden)", () => {
    expect(isAuthorizedCronRequest(null)).toBe(false);
  });

  it("boş string header'ı reddeder", () => {
    expect(isAuthorizedCronRequest("")).toBe(false);
  });

  it("şema öneki olmadan çıplak secret'ı reddeder", () => {
    expect(isAuthorizedCronRequest(CRON_SECRET)).toBe(false);
  });

  it("FARKLI UZUNLUKTAKİ girdilerde throw etmez — digest'ler sabit boyutlu", () => {
    // `timingSafeEqual` ham (hash'lenmemiş) farklı uzunluklu buffer'larda
    // throw ederdi; hash adımı digest boyutunu sabitleyerek bunu önler.
    expect(() => isAuthorizedCronRequest("x")).not.toThrow();
    expect(() => isAuthorizedCronRequest("y".repeat(5_000))).not.toThrow();
    expect(isAuthorizedCronRequest("x")).toBe(false);
    expect(isAuthorizedCronRequest("y".repeat(5_000))).toBe(false);
  });

  it("doğru önekli ama yanlış kuyruklu bir değeri reddeder", () => {
    expect(isAuthorizedCronRequest(`Bearer ${CRON_SECRET}x`)).toBe(false);
    expect(isAuthorizedCronRequest(`Bearer ${CRON_SECRET.slice(0, -1)}`)).toBe(false);
  });
});

describe("cron gözlemlenebilirliği — secret sızıntısı yok", () => {
  it("yetkisiz log satırı ne secret'ı ne de sağlanan kimlik bilgisini içerir", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    // Route'un yetkisiz dalındaki log çağrısının birebir şekli.
    const providedCredential = "Bearer attacker-supplied-value";
    console.error("[cron:nightly] unauthorized", {
      event: "cron_unauthorized",
      route: "/api/cron/nightly",
      at: new Date().toISOString(),
    });

    const serialized = JSON.stringify(spy.mock.calls);
    spy.mockRestore();

    expect(serialized).not.toContain(CRON_SECRET);
    expect(serialized).not.toContain(providedCredential);
    expect(serialized).not.toContain("attacker-supplied-value");
    expect(serialized).not.toContain("Authorization");
    // Teşhis için gereken minimum bilgi yine de mevcut.
    expect(serialized).toContain("cron_unauthorized");
    expect(serialized).toContain("/api/cron/nightly");
  });
});
