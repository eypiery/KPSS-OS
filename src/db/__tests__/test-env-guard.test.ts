import { describe, expect, it } from "vitest";
import { resolveTestEnvironmentFromEnv } from "./test-env";

/**
 * Red Team C-07 — Bölüm 16 "guard'ın dişleri var mı" kanıtı. Bu dosya
 * `*.integration.test.ts` DEĞİLDİR — birim test config'inde (`vitest.
 * config.ts`) çalışır, gerçek Supabase'e hiç dokunmaz. `resolveTestEnvironmentFromEnv`
 * saf bir fonksiyondur (bkz. `test-env.ts`); burada enjekte edilen sahte
 * ortam nesneleri üzerinde guard mantığının GERÇEKTEN reddettiğini/kabul
 * ettiğini doğrular — yalnızca "guard var" iddiasını değil.
 */

const TEST_URL = "https://phdjqdsylbouexulzbjj.supabase.co";
const PRODUCTION_URL = "https://kqovzwfxnwrjhzqddpoc.supabase.co";

const VALID_TEST_ENV: Record<string, string> = {
  KPSS_TEST_ENV: "true",
  TEST_SUPABASE_URL: TEST_URL,
  TEST_SUPABASE_ANON_KEY: "test-anon-key",
  TEST_SUPABASE_SERVICE_ROLE: "test-service-role",
  TEST_DATABASE_URL: "postgresql://postgres:pw@test-host:5432/postgres",
};

function omit(env: Record<string, string>, key: string): Record<string, string> {
  const copy = { ...env };
  delete copy[key];
  return copy;
}

describe("resolveTestEnvironmentFromEnv — guard'ın dişleri var mı (C-07 Bölüm 16)", () => {
  it("(A) PRODUCTION proje referansı + işaret yok → mutasyon başlangıcı hiçbir DB/Auth/Storage yazımından ÖNCE FAIL olur", () => {
    expect(() =>
      resolveTestEnvironmentFromEnv({
        TEST_SUPABASE_URL: PRODUCTION_URL,
        TEST_SUPABASE_ANON_KEY: "x",
        TEST_SUPABASE_SERVICE_ROLE: "x",
        TEST_DATABASE_URL: "postgresql://x",
        // KPSS_TEST_ENV kasıtlı olarak eksik.
      }),
    ).toThrow(/KPSS_TEST_ENV/);
  });

  it("(A2) PRODUCTION proje referansı + işaret VARSA bile → REDDEDİLİR (ref kontrolü işaretten bağımsız)", () => {
    expect(() =>
      resolveTestEnvironmentFromEnv({
        ...VALID_TEST_ENV,
        TEST_SUPABASE_URL: PRODUCTION_URL,
      }),
    ).toThrow(/PRODUCTION projesine işaret/);
  });

  it("(A3) TEST_SUPABASE_URL, mevcut NEXT_PUBLIC_SUPABASE_URL (production) ile aynı projeye işaret ediyorsa → REDDEDİLİR (dinamik ikinci katman)", () => {
    expect(() =>
      resolveTestEnvironmentFromEnv({
        ...VALID_TEST_ENV,
        TEST_SUPABASE_URL: "https://otherref123.supabase.co",
        NEXT_PUBLIC_SUPABASE_URL: "https://otherref123.supabase.co",
      }),
    ).toThrow(/AYNI projeye işaret/);
  });

  it("(B) izole TEST projesi + tüm alanlar + işaret mevcut → KABUL EDİLİR", () => {
    const resolved = resolveTestEnvironmentFromEnv(VALID_TEST_ENV);
    expect(resolved.projectRef).toBe("phdjqdsylbouexulzbjj");
    expect(resolved.url).toBe(TEST_URL);
    expect(resolved.databaseUrl).toBe(VALID_TEST_ENV.TEST_DATABASE_URL);
  });

  it("(C) eksik TEST_SUPABASE_SERVICE_ROLE → FAIL", () => {
    const rest = omit(VALID_TEST_ENV, "TEST_SUPABASE_SERVICE_ROLE");
    expect(() => resolveTestEnvironmentFromEnv(rest)).toThrow(/TEST_SUPABASE_SERVICE_ROLE/);
  });

  it("(D) eksik KPSS_TEST_ENV işareti → FAIL", () => {
    const rest = omit(VALID_TEST_ENV, "KPSS_TEST_ENV");
    expect(() => resolveTestEnvironmentFromEnv(rest)).toThrow(/KPSS_TEST_ENV/);
  });

  it("eksik TEST_SUPABASE_URL → FAIL", () => {
    const rest = omit(VALID_TEST_ENV, "TEST_SUPABASE_URL");
    expect(() => resolveTestEnvironmentFromEnv(rest)).toThrow(/TEST_SUPABASE_URL/);
  });

  it("eksik TEST_DATABASE_URL → FAIL", () => {
    const rest = omit(VALID_TEST_ENV, "TEST_DATABASE_URL");
    expect(() => resolveTestEnvironmentFromEnv(rest)).toThrow(/TEST_DATABASE_URL/);
  });

  it("geçersiz biçimli TEST_SUPABASE_URL (supabase.co değil) → FAIL", () => {
    expect(() =>
      resolveTestEnvironmentFromEnv({ ...VALID_TEST_ENV, TEST_SUPABASE_URL: "https://evil.example.com" }),
    ).toThrow(/beklenen/);
  });

  it("hata mesajları sırları içermez (yalnızca değişken ADLARI, değerler değil)", () => {
    let message = "";
    try {
      resolveTestEnvironmentFromEnv({ ...VALID_TEST_ENV, TEST_SUPABASE_SERVICE_ROLE: undefined });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain("TEST_SUPABASE_SERVICE_ROLE");
    expect(message).not.toContain(VALID_TEST_ENV.TEST_DATABASE_URL);
  });
});
