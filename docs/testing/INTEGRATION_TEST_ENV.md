# Entegrasyon Testi Ortamı — İzole TEST Supabase Projesi (C-07)

Bu belge, mutasyon içeren entegrasyon testlerinin (`*.integration.test.ts`)
neden ve nasıl **PRODUCTION'dan tamamen izole** bir Supabase projesine karşı
çalıştığını belgeler. Hiçbir gerçek değer (URL, anahtar, parola, bağlantı
dizesi) içermez — yalnızca değişken ADLARI ve kurulum adımları.

## Neden ayrı bir proje?

Mutasyon içeren entegrasyon testleri gerçek `auth.users` satırları oluşturur,
Storage'a yazar, DB'ye INSERT/UPDATE/DELETE yapar. Bunların PRODUCTION
projesine (`kpss-os`) karşı çalışması kabul edilemez bir risktir. Bu yüzden
ayrı, izole bir Supabase projesi (`kpss-os-test`) kullanılır — Supabase
Branching (Pro Plan gerektirir) bu repo'nun organizasyonu `free` planda
olduğundan kullanılamadı; onun yerine tamamen ayrı bir proje seçildi.

## Merkezi guard

`src/db/__tests__/test-env.ts` — her mutasyon içeren entegrasyon test
dosyası yüklenmeden ÖNCE (`src/test/vitest-setup.integration.ts`, Vitest
`setupFiles`), aşağıdaki koşullardan biri sağlanmazsa **throw eder** ve tüm
koşuyu hiçbir DB/Auth/Storage bağlantısı kurulmadan iptal eder (fail-closed):

- `KPSS_TEST_ENV=true` açık işareti yok
- `TEST_SUPABASE_URL` / `TEST_SUPABASE_ANON_KEY` / `TEST_SUPABASE_SERVICE_ROLE`
  / `TEST_DATABASE_URL`'den biri eksik
- çözülen `TEST_SUPABASE_URL` proje referansı, bilinen PRODUCTION referansıyla
  eşleşiyor (sabit liste + `NEXT_PUBLIC_SUPABASE_URL` varsa dinamik ikinci
  katman karşılaştırması)

Guard geçerse, üretim kodunun okuduğu genel adları (`DATABASE_URL`,
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE`) doğrulanmış TEST_* değerleriyle doldurur — böylece
`@/db/client.ts`, `@/lib/env.ts` gibi mevcut production kodu hiç
değiştirilmeden, test process'i içinde her zaman izole TEST projesine bağlanır.

Guard'ın PRODUCTION referansını gerçekten reddettiğinin kanıtı:
`src/db/__tests__/test-env-guard.test.ts` (birim suite'te, gerçek Supabase'e
hiç dokunmadan çalışır).

## Gerekli ortam değişkenleri (yalnızca ADLAR)

`.env.test.local` dosyasında tanımlanır (proje kökünde, **asla commit
edilmez** — `.gitignore`'daki `.env*` deseni zaten kapsar):

- `KPSS_TEST_ENV`
- `TEST_SUPABASE_URL`
- `TEST_SUPABASE_ANON_KEY`
- `TEST_SUPABASE_SERVICE_ROLE`
- `TEST_DATABASE_URL`

Değerler asla bu repoya, herhangi bir commit'e veya sohbet geçmişine
yazılmaz. `.env.test.local`, kullanıcının kendi güvenlik hook'u
(`.claude/hooks/block-env-write.mjs`) tarafından otomatik araç yazımına
karşı korunur — yalnızca kullanıcı kendi editörüyle düzenler.

## Kurulum (özet)

1. Ayrı bir Supabase projesi oluştur (production'dan farklı proje ref'i).
2. Tüm migration dosyalarını (`src/db/migrations/0000...` → son migration,
   **hiçbiri değiştirilmeden**) o projeye uygula.
3. Yalnızca global katalogu seed et: `subjects` (6 satır) + `topics`
   (104 satır) — `docs/master-program/KPSS_OS_topics_v1_0.json` kaynaklı.
   Kullanıcıya özel `program_days`/`tasks`/`settings` seed edilmez;
   `ensureProgramProvisioned()` bunları disposable test kullanıcıları için
   disk üzerindeki JSON'dan anlık üretir.
4. `.env.test.local`'ı yukarıdaki 5 değişkenle doldur.
5. Guard'ı doğrula: `npm run test:integration:check-env`
6. Entegrasyon testlerini çalıştır: `npm run test:integration`

## Script'ler

- `npm run test:unit` — Supabase'e hiç dokunmaz (`*.integration.test.ts`
  hariç tutulur, bkz. `vitest.config.ts`).
- `npm run test:integration:check-env` — yalnızca guard'ı çalıştırır,
  hiçbir DB/Auth/Storage bağlantısı kurmaz. PASS/FAIL + çözülen proje
  referansını yazdırır, sır yazdırmaz.
- `npm run test:integration` — `vitest.integration.config.ts` ile yalnızca
  `*.integration.test.ts` dosyalarını, guard'dan geçtikten sonra, izole TEST
  projesine karşı çalıştırır.

## Yasaklar

- Mutasyon içeren entegrasyon testleri **asla** PRODUCTION'a (`kpss-os`,
  proje ref'i bu repoda `.env.local`'da yaşar) karşı çalıştırılmaz. Guard
  bunu kod seviyesinde engeller; bu belge yalnızca bunu doğrular.
- `auth.users`, session/refresh token, herhangi bir kullanıcıya-ait
  PRODUCTION tablosu veya owner verisi TEST projesine **asla** kopyalanmaz.
  TEST projesi PRODUCTION'ın bir dump/restore kopyası değildir — yalnızca
  migration'lardan + global katalog seed'inden reprodüklenir.
- Gelecekte CI'a entegrasyon test job'u eklenirse, o job **yalnızca**
  `TEST_*` secret'larını (yukarıdaki adlarla, CI secret store'unda) kullanır
  — PRODUCTION secret'ları CI'da entegrasyon testleri için asla
  kullanılmaz. Bugün hiçbir CI workflow'u test çalıştırmıyor (yalnızca
  `nightly-backup.yml` var); bu gereksinim, böyle bir job eklendiğinde
  geçerli olacak bir ön koşuldur.

## İlgili belgeler

- `docs/security/KPSS_OS_Security_Invariants.md` — TEST-01/02/03
  invariant'ları (bu izolasyonun kalıcı güvenlik gereksinimleri).
- `.env.example` — PRODUCTION değişken adları + bu TEST_* adlarının kısa
  özeti (değersiz, yalnızca dokümantasyon).
