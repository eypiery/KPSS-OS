import { config } from "dotenv";
import { resolveTestEnvironment } from "../src/db/__tests__/test-env";

/**
 * Red Team C-07 — Bölüm 13 `test:integration:check-env`. Entegrasyon
 * testlerini hiç çalıştırmadan, yalnızca merkezi guard'ın (`test-env.ts`)
 * mevcut `.env.test.local`/`.env.test` ile PASS/FAIL vereceğini doğrular.
 * Hiçbir Supabase/DB/Auth bağlantısı KURMAZ — yalnızca ortam değişkenlerini
 * okur ve biçim/kimlik kontrolünü çalıştırır.
 */
config({ path: ".env.test.local" });
config({ path: ".env.test" });

try {
  const resolved = resolveTestEnvironment();
  console.log("[test-env] PASS — izole TEST projesi doğrulandı.");
  console.log(`[test-env] proje referansı: ${resolved.projectRef}`);
  process.exit(0);
} catch (err) {
  console.error("[test-env] FAIL —", err instanceof Error ? err.message : String(err));
  process.exit(1);
}
