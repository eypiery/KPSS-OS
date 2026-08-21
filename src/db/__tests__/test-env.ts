/**
 * Red Team C-07 — merkezi TEST ortam çözücüsü + üretim koruması.
 *
 * Amaç: mutasyon içeren entegrasyon testlerinin PRODUCTION Supabase
 * projesine karşı VARSAYILAN OLARAK asla çalışmaması (fail-closed). Bu
 * dosya, üretim kodunun (`@/lib/env`, `@/db/client`, vb.) okuduğu genel
 * adlarla (`DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, ...) ÇAKIŞMAYAN,
 * açıkça test'e özel adlar (`TEST_*`) okur ve doğrular. Üretim adları bu
 * dosyada asla "sessizce" (fallback olarak) okunmaz.
 *
 * Kullanım: `applyTestEnvironment()` yalnızca entegrasyon test process'inin
 * `setupFiles` aşamasında (`src/test/vitest-setup.integration.ts`), HERHANGİ
 * bir test dosyası yüklenmeden ÖNCE çağrılır. Guard başarısız olursa throw
 * eder — Vitest setup'ı başarısız sayar ve TÜM koşuyu, hiçbir DB/Auth/
 * Storage istemcisi kurulmadan iptal eder.
 */

export type TestEnvironment = {
  url: string;
  anonKey: string;
  serviceRole: string;
  databaseUrl: string;
  projectRef: string;
};

/**
 * Bilinen PRODUCTION proje referansları — `NEXT_PUBLIC_SUPABASE_URL`
 * `https://<ref>.supabase.co` biçiminde olduğundan, ref zaten tarayıcıya
 * gönderilen public bir alt alan adıdır (sır değildir). Sabit liste,
 * `NEXT_PUBLIC_SUPABASE_URL` ortamda tanımlı OLMASA bile (ör. yalnızca
 * TEST_* değişkenleriyle çalışan bir CI job'ında) korumanın devam etmesini
 * sağlar. Aşağıdaki dinamik karşılaştırma (`NEXT_PUBLIC_SUPABASE_URL` varsa)
 * bu sabitin ileride eskimesine karşı İKİNCİ bir savunma katmanıdır.
 */
const KNOWN_PRODUCTION_PROJECT_REFS = new Set<string>(["kqovzwfxnwrjhzqddpoc"]);

/**
 * PRODUCTION `OWNER_USER_ID` (Bölüm 21.1 tek-kullanıcı ilkesi, `.env.local`).
 * Sır değildir (bir kullanıcı satırının birincil anahtarı) — ancak bir
 * DEĞİŞMEZ olarak buraya sabitlenmesi, yıkıcı test helper'larının bu
 * kimliğe karşı ASLA işlem yapmamasını garanti eden bağımsız bir son
 * kontrol sağlar (proje-ref izolasyonu zaten yeterli olsa da savunma
 * derinliği için).
 */
export const PRODUCTION_OWNER_USER_ID = "ce6772a9-683b-4541-a66b-3e27e52cf123";

function extractProjectRef(supabaseUrl: string): string {
  const match = /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/i.exec(supabaseUrl.trim());
  if (!match) {
    throw new Error(
      "resolveTestEnvironment: TEST_SUPABASE_URL beklenen `https://<ref>.supabase.co` biçiminde değil.",
    );
  }
  return match[1].toLowerCase();
}

/**
 * Saf fonksiyon — enjekte edilen bir ortam nesnesi üzerinde çalışır (gerçek
 * `process.env`'e bağımlı DEĞİL). Bu, Bölüm 16 "guard'ın dişleri var mı"
 * testlerinin gerçek Supabase/Auth/Storage'a hiç dokunmadan, saniyeler
 * içinde ve deterministik biçimde guard mantığını doğrulamasını sağlar.
 */
export function resolveTestEnvironmentFromEnv(env: Record<string, string | undefined>): TestEnvironment {
  if (env.KPSS_TEST_ENV !== "true") {
    throw new Error(
      "resolveTestEnvironment: KPSS_TEST_ENV=true işareti bulunamadı — mutasyon içeren " +
        "entegrasyon testleri açık bir test-ortamı işareti olmadan ÇALIŞTIRILAMAZ.",
    );
  }

  const rawUrl = env.TEST_SUPABASE_URL;
  const rawAnonKey = env.TEST_SUPABASE_ANON_KEY;
  const rawServiceRole = env.TEST_SUPABASE_SERVICE_ROLE;
  const rawDatabaseUrl = env.TEST_DATABASE_URL;

  const missing = [
    !rawUrl && "TEST_SUPABASE_URL",
    !rawAnonKey && "TEST_SUPABASE_ANON_KEY",
    !rawServiceRole && "TEST_SUPABASE_SERVICE_ROLE",
    !rawDatabaseUrl && "TEST_DATABASE_URL",
  ].filter((v): v is string => Boolean(v));
  if (missing.length > 0 || !rawUrl || !rawAnonKey || !rawServiceRole || !rawDatabaseUrl) {
    throw new Error(
      `resolveTestEnvironment: eksik test ortam değişkenleri: ${missing.join(", ")}. ` +
        "Bkz. .env.test.example.",
    );
  }
  const url = rawUrl;
  const anonKey = rawAnonKey;
  const serviceRole = rawServiceRole;
  const databaseUrl = rawDatabaseUrl;

  const projectRef = extractProjectRef(url);

  if (KNOWN_PRODUCTION_PROJECT_REFS.has(projectRef)) {
    throw new Error(
      "resolveTestEnvironment: TEST_SUPABASE_URL PRODUCTION projesine işaret ediyor — " +
        "mutasyon içeren entegrasyon testleri REDDEDİLDİ (fail-closed).",
    );
  }

  // İkinci, dinamik savunma katmanı: gerçek `NEXT_PUBLIC_SUPABASE_URL` da
  // ortamda mevcutsa (ör. `.env.local` yüklendiği için), test projesinin bu
  // değerle ÇAKIŞMADIĞINI ayrıca doğrula. `KNOWN_PRODUCTION_PROJECT_REFS`
  // sabitinin ileride eskimesi (ör. proje taşınırsa) ihtimaline karşı.
  const productionUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  if (productionUrl) {
    let productionRef: string | null = null;
    try {
      productionRef = extractProjectRef(productionUrl);
    } catch {
      productionRef = null;
    }
    if (productionRef && productionRef === projectRef) {
      throw new Error(
        "resolveTestEnvironment: TEST_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_URL (production) ile " +
          "AYNI projeye işaret ediyor — mutasyon içeren entegrasyon testleri REDDEDİLDİ (fail-closed).",
      );
    }
  }

  return { url, anonKey, serviceRole, databaseUrl, projectRef };
}

/**
 * P2-A closure — `applyTestEnvironment()` (aşağıda) bu fonksiyonu çağırdıktan
 * SONRA `process.env.NEXT_PUBLIC_SUPABASE_URL`'i TEST değerine alias'lar
 * (üretim kodunun test process'i içinde doğru projeye bağlanması için
 * KASITLI bir yan etki). Ancak bu, aynı process içindeki SONRAKİ her
 * `resolveTestEnvironment()` çağrısının (ör. `tryConnect()`, her entegrasyon
 * test dosyasının kendi `beforeAll`/`beforeEach`'i — hepsi bu fonksiyonu
 * TEKRAR çağırır) yukarıdaki dinamik ikinci-katman karşılaştırmasını KENDİ
 * ÖNCEKİ alias'ına karşı yapmasına yol açardı: `NEXT_PUBLIC_SUPABASE_URL`
 * artık zaten `TEST_SUPABASE_URL` ile AYNI (çünkü onu BİZ öyle yaptık), bu
 * da HER ZAMAN "production ile çakışıyor" YANLIŞ POZİTİFİNE neden oluyordu
 * (ampirik olarak doğrulandı: 2. çağrıdan itibaren guard'ın KENDİSİ TEST
 * projesini reddediyordu — testler production'a değil, guard'ın kendi
 * hatasına çarpıp SESSİZCE skip oluyordu).
 *
 * Düzeltme BURADA yaşar (`resolveTestEnvironmentFromEnv` DEĞİL — o saf
 * kalır, Bölüm 16 guard testleri her çağrıda kendi enjekte ettiği env
 * nesnesiyle çalışır, global state'e dokunmaz): gerçek (henüz alias'lanmamış)
 * `NEXT_PUBLIC_SUPABASE_URL` değerini process başına YALNIZCA BİR KEZ —
 * bu sarmalayıcının İLK çağrısında, ki bu her zaman `applyTestEnvironment()`
 * çağrısıdır, mutasyondan ÖNCE — yakalayıp önbelleğe alırız. Sonraki tüm
 * çağrılar canlı (mutasyona açık) `process.env.NEXT_PUBLIC_SUPABASE_URL`
 * yerine bu ilk-görülen anlık görüntüyü kullanır.
 */
let productionUrlSnapshotCaptured = false;
let productionUrlSnapshot: string | undefined;

export function resolveTestEnvironment(): TestEnvironment {
  if (!productionUrlSnapshotCaptured) {
    productionUrlSnapshot = process.env.NEXT_PUBLIC_SUPABASE_URL;
    productionUrlSnapshotCaptured = true;
  }
  return resolveTestEnvironmentFromEnv({ ...process.env, NEXT_PUBLIC_SUPABASE_URL: productionUrlSnapshot });
}

/**
 * Yalnızca `src/test/vitest-setup.integration.ts` tarafından, her
 * entegrasyon test dosyası yüklenmeden ÖNCE çağrılır. Guard geçerse, üretim
 * kodunun zaten okuduğu genel adları (`DATABASE_URL` vb.) doğrulanmış
 * TEST_* değerleriyle doldurur — böylece `@/db/client.ts`, `@/lib/env.ts`
 * gibi mevcut production kodu HİÇ DEĞİŞTİRİLMEDEN, test process'i içinde
 * her zaman izole test projesine bağlanır. Guard BAŞARISIZ olursa hiçbir
 * client hiç kurulmadan throw eder → Vitest setup dosyası başarısız olur →
 * tüm entegrasyon koşusu, hiçbir DB/Auth/Storage yazımı olmadan iptal edilir.
 */
export function applyTestEnvironment(): TestEnvironment {
  const resolved = resolveTestEnvironment();
  process.env.DATABASE_URL = resolved.databaseUrl;
  process.env.NEXT_PUBLIC_SUPABASE_URL = resolved.url;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = resolved.anonKey;
  process.env.SUPABASE_SERVICE_ROLE = resolved.serviceRole;
  return resolved;
}

/**
 * Bölüm 6 — yıkıcı test helper'ları (ör. `deleteTestAuthUser`) için sabit
 * denylist kontrolü. Proje-ref izolasyonu (yukarısı) zaten tek başına
 * yeterli olsa da, bu bağımsız bir ikinci katmandır: hangi Supabase
 * projesine bağlı olunursa olunsun, PRODUCTION `OWNER_USER_ID`'ye karşı
 * hiçbir yıkıcı test işlemi ÇALIŞTIRILAMAZ.
 */
export function assertNotProductionOwnerId(userId: string, context: string): void {
  if (userId === PRODUCTION_OWNER_USER_ID) {
    throw new Error(
      `${context}: hedef userId PRODUCTION OWNER_USER_ID ile eşleşiyor — yıkıcı test işlemi REDDEDİLDİ.`,
    );
  }
}
