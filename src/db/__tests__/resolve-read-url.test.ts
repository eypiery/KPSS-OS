import { describe, expect, it } from "vitest";
import { resolveReadDatabaseUrl } from "@/db/resolve-read-url";

/**
 * DB-SCALE-A §12.2 — "separate read URL can be resolved without changing
 * write URL". Bu dosya `*.integration.test.ts` DEĞİLDİR — birim config'inde
 * çalışır, gerçek Supabase'e hiç dokunmaz (`resolveReadDatabaseUrl` saf bir
 * fonksiyondur, `test-env-guard.test.ts`teki `resolveTestEnvironmentFromEnv`
 * ile AYNI ilke).
 */
describe("resolveReadDatabaseUrl", () => {
  it("DATABASE_READ_URL tanımsızsa write URL'e güvenle düşer", () => {
    expect(resolveReadDatabaseUrl("postgresql://primary/db", undefined)).toBe("postgresql://primary/db");
  });

  it("DATABASE_READ_URL boş string ise write URL'e düşer (bağlantı hatası değil)", () => {
    expect(resolveReadDatabaseUrl("postgresql://primary/db", "")).toBe("postgresql://primary/db");
  });

  it("DATABASE_READ_URL tanımlıysa write URL DEĞİŞMEDEN kendi değeri çözülür", () => {
    const result = resolveReadDatabaseUrl("postgresql://primary/db", "postgresql://replica/db");
    expect(result).toBe("postgresql://replica/db");
  });

  it("write URL argümanı hiçbir durumda mutasyona uğramaz", () => {
    const writeUrl = "postgresql://primary/db";
    resolveReadDatabaseUrl(writeUrl, "postgresql://replica/db");
    expect(writeUrl).toBe("postgresql://primary/db");
  });
});
