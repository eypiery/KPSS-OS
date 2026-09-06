import { config } from "dotenv";

// Next.js .env.local'ı otomatik yükler; Vitest yüklemez — burada elle yapıyoruz.
config({ path: ".env.local" });
config({ path: ".env" });

// Gemini 3.8 High — temiz CI ortamında (.env.local/.env yok) altı gerçekten
// hermetik varsayılan-suite dosyası, `@/lib/env`'in eager `loadEnv()`'i
// (veya middleware'in doğrudan `process.env` okuması) yüzünden import/çalışma
// zamanında çöküyordu — bu dosyaların kendisi hiçbir gerçek DB/Supabase/ağ
// bağlantısı KURMUYOR (PGlite/loopback-only), yalnızca bu üretim modüllerini
// import ediyor. Aşağıdaki değerler SADECE burada, yalnızca değişken hâlâ
// TANIMSIZSA devreye girer (`||=` — dotenv'den veya CI secret'larından gelen
// gerçek bir TEST_*/geliştirici değeri asla ezilmez) ve açıkça sahte, üretime
// asla erişemeyecek, deterministik placeholder'lardır:
//   - Supabase URL/anon key gerçek bir ağ isteği YAPMAZ (middleware/route
//     testleri istemciyi yalnızca OLUŞTURUR, hiçbir assertion gerçek bir
//     `fetch` tetiklemez) — 127.0.0.1 + ayrılmamış bir port kasıtlı.
//   - DATABASE_URL hiçbir zaman açılmaz (bu 6 dosyanın hiçbiri `db/client`ı
//     import etmez) — yalnızca `@/lib/env`'in Zod şemasını geçmesi için var.
//   - CRON_SECRET/OWNER_USER_ID salt şema-şekli placeholder'lardır.
// `src/lib/env.ts` KENDİSİ değişmedi — üretimde (bu setup dosyası hiç
// yüklenmeden) eksik env hâlâ fail-closed throw eder.
process.env.NEXT_PUBLIC_SUPABASE_URL ||= "http://127.0.0.1:1";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= "dummy-anon-key-test-only";
process.env.SUPABASE_SERVICE_ROLE ||= "dummy-service-role-test-only";
process.env.DATABASE_URL ||= "postgresql://test:test@127.0.0.1:1/kpss_test";
process.env.CRON_SECRET ||= "dummy-cron-secret-test-only";
process.env.OWNER_USER_ID ||= "00000000-0000-4000-8000-000000000000";
