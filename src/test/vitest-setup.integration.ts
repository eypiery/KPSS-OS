import { config } from "dotenv";
import { applyTestEnvironment } from "@/db/__tests__/test-env";

// `vitest-setup.ts` (temel setup, bu listede İLK sırada çalışır) zaten
// `.env.local`/`.env`'i yükler — üretim değerleri burada da mevcut olabilir.
// Aşağıdaki `.env.test.local`/`.env.test`, `TEST_*` adlarını ekler (dotenv
// var olan anahtarların ÜZERİNE YAZMAZ, yalnızca eksikleri doldurur).
config({ path: ".env.test.local" });
config({ path: ".env.test" });

// Red Team C-07 — merkezi guard. `TEST_*` eksikse, `KPSS_TEST_ENV=true`
// işareti yoksa veya çözülen proje PRODUCTION'a işaret ediyorsa burada
// THROW eder — bu, `setupFiles` aşamasında olduğundan, HİÇBİR entegrasyon
// test dosyası (ve onun `@/db/client`, `@supabase/supabase-js` importları)
// henüz yüklenmeden önce çalışır. Throw = Vitest bu setup dosyasını
// başarısız sayar = tüm entegrasyon koşusu, hiçbir DB/Auth/Storage
// bağlantısı kurulmadan iptal edilir (fail-closed).
//
// Guard geçerse, üretim kodunun okuduğu genel adları (`DATABASE_URL` vb.)
// doğrulanmış TEST_* değerleriyle doldurur (bkz. `test-env.ts`).
applyTestEnvironment();
