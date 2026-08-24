# KPSS-OS — Güvenlik Invariant'ları

Bu belge, Kapsamlı Red Team Denetimi'nin (2026-08-18) ve onu takip eden Wave 1
Remediation turunun ürettiği kararların **kalıcı kaydıdır**. Amaç: bugün
kapatılan gedikler gelecekteki bir özellik (AI, oyunlar, sosyal, ödeme,
mobil) eklenirken **yeniden açılmasın**.

Bu bir tasarım önerisi değil, ihlal edilmemesi gereken bir kural listesidir.
Bir invariant ihlal edilmeden ÖNCE bu dosya güncellenmeli/genişletilmeli —
sessizce atlanmamalı.

---

## Nasıl okunur

- **AUTH/AUTHZ/RLS/FK/FN/SEC/IN/OUT** — bugün UYGULANMIŞ, canlıda doğrulanmış
  invariant'lar. İhlali mevcut bir P0/P1 bulgusudur.
- **AI/GAME/SOCIAL/PAY/UPLOAD/RT** — henüz inşa EDİLMEMİŞ özellikler için
  ZORUNLU sözleşmelerdir. "Henüz yok" bu invariant'ları es geçme gerekçesi
  DEĞİLDİR — ilgili özellik başlamadan ÖNCE bu invariant'lar karşılanmalıdır.

---

## Kimlik ve Oturum

### AUTH-01 — Caller identity sunucuda çözülür
Her Server Action / Route Handler, çağıranın kimliğini **sunucu tarafında**
(`getAuthenticatedUser()` / `getClaims()`) çözer. Client'tan gelen bir
`userId`/`email` parametresi kimlik OLARAK asla kabul edilmez.

**Kanıt (bugün):** repo-wide inceleme — 26 kayıtlı Server Action'ın hiçbiri
`userId`'yi parametre olarak almıyor; hepsi `getAuthenticatedUser()`/
`createSupabaseServerClient().auth.getUser()` çağırıyor.

### AUTH-02 — Middleware TEK yetkilendirme sınırı değildir
`src/middleware.ts` bir UX/redirect katmanıdır (oturumsuz kullanıcıyı
`/giris`'e yönlendirir) — bir authorization sınırı DEĞİLDİR. Her Server
Action/Route Handler kendi kimlik doğrulamasını BAĞIMSIZ olarak tekrar yapar
(middleware bypass edilse bile action'lar güvende kalır).

### AUTH-03 — Revocation semantiği açıkça kabul edilmiş bir tradeoff'tur
`getClaims()` asimetrik JWT'yi YEREL doğrular (`src/lib/supabase/server.ts`,
`middleware.ts`) — bu, logout/parola değişikliği/hesap silme sonrası
**access-token'ın kendi `exp`'ine kadar** teknik olarak geçerli kalabileceği
anlamına gelir. Bu bilinçli bir performans tradeoff'udur, kaza değil. Bu
pencereyi küçültmenin iki yolu: (a) Supabase JWT expiry'sini kısaltmak, (b)
hassas işlemlerden (parola değişikliği — bkz. AUTH-04) sonra
`signOut({scope})` ile refresh-token'ı DB seviyesinde anında iptal etmek.

### AUTH-04 — Hassas kimlik-değişikliği işlemleri re-auth + session revocation gerektirir
Parola değişikliği gibi hesap-devralma riski taşıyan işlemler:
1. `updateUser`/eşdeğeri çağrılmadan ÖNCE mevcut kimlik bilgisi
   (`signInWithPassword` ile mevcut parola) doğrulanır.
2. Hedef e-posta/hesap HER ZAMAN aktif oturumdan gelir, istekten asla kabul
   edilmez.
3. Başarılı değişiklik sonrası `signOut({scope: "others"})` ile diğer TÜM
   oturumların refresh token'ı DB seviyesinde iptal edilir (AUTH-03'ün
   bıraktığı pencereyi kapatır).
4. Hata mesajları jeneriktir — "mevcut parola yanlış" ile "hesap durumu
   farklı" ayırt ettirilmez (anti-enumeration).

**Kanıt (Wave 1, C-05):** `src/actions/settings.ts` `changePassword` — canlı
Supabase Auth SDK ile doğrulandı (`change-password-auth.integration.test.ts`):
yanlış mevcut parola reddedilir; doğru parola + `updateUser` başarılı olur;
`signOut({scope:"others"})` diğer oturumun refresh token'ını DB'de iptal
eder, çağıran oturumu canlı bırakır.

---

## Yetkilendirme

### AUTHZ-01 — Client-supplied userId asla sahiplik vermez
Bir kaydın sahibi HER ZAMAN sunucuda çözülen `userId` ile belirlenir. Bir
action `wrongAnswerId`/`taskId`/... gibi bir yabancı-anahtar kabul edebilir,
ama bunun ÇAĞIRANA ait olup olmadığını kendisi doğrular — asla varsaymaz.

**Kanıt (Wave 1, C-03):** `assertWrongAnswerOwnership` (`src/application/
wrong-answer-photo.ts`) — çağıranın `wrongAnswerId`sinin gerçekten kendisine
ait olduğunu, herhangi bir Storage/DB yan etkisinden ÖNCE doğrular.

### AUTHZ-02 — Rol DB'de yaşar, JWT custom claim'de veya client state'te değil
Rol bir DB kolonunda/tablosunda yaşar, kullanıcının kendisi tarafından
yazılamaz (kolon-seviyeli grant/RLS policy ile korunur), ve JWT'ye gömülmez
(JWT client tarafından decode edilebilir/manipüle edilemez olsa bile, roller
"sunucu her istekte DB'den okur" ilkesine tabidir — bkz. GAME-01/SOCIAL-01'in
aynı ilkesi).

**Gerçek uygulama (P2-A, 2026-08-21, bkz. C-16 kapanışı aşağıda):**
`profiles.ke_role` (migration 0034, nullable enum, varsayılan NULL = rolsüz
= en az ayrıcalıklı). `authenticated` rolüne bu tabloda hiçbir INSERT/UPDATE
policy'si YOK (migration 0022'den beri) — bir kullanıcı kendi rolünü hiçbir
sıradan profil/settings güncelleme yolundan ASLA değiştiremez, DB seviyesinde
garanti edilir. `src/actions/knowledge-engine/auth.ts`teki `requireKeRole()`/
`resolveKeRoleForUser()` DB'den (`withRlsDb`, `select_own` RLS'i ile
kullanıcı yalnızca KENDİ rolünü okuyabilir) çözer; client'ın gönderdiği
`actingAs`/`proposedBy`/`approverId`/`reviewerId`/`actorId` alanları Server
Action Zod şemalarından TAMAMEN KALDIRILDI (bkz. `governance.schema.ts`/
`review.schema.ts` `*ActionSchema`) — bu, ilk somut, tek-rol-per-profile KE
uygulamasıdır; genel (KE-dışı) bir "admin/moderator" ihtiyacı doğarsa aynı
ilke (DB-yaşayan, client-yazamaz, JWT'ye gömülmez) geçerliliğini korur.

### AUTHZ-03 — Her write path sahipliği HEM uygulamada HEM DB'de doğrular
RLS ikinci hattır, TEK hat değildir. Bir composite ownership FK veya RLS
politikası varlığı, uygulama katmanının kendi `WHERE user_id = ...`
filtresini yazmaktan MUAF tutmaz — ikisi birden gereklidir (defense in
depth; PostgREST/Data API gibi RLS'in TEK savunma olduğu bir yüzeyde
uygulama katmanının hiç çalışmadığı senaryolar için, bkz. RLS-03).

**Kanıt (Wave 1, C-03):** `setWrongAnswerPhotoPathCore`nun kendi
`and(eq(id), eq(userId))` filtresi + composite ownership FK (migration
0026) + `assertWrongAnswerOwnership`'in ayrı, upload-öncesi kontrolü — üç
bağımsız katman.

---

## Veritabanı / RLS

### RLS-01 — Kullanıcıya ait her tablo cross-user erişimi reddeder
`owner_all` politikası (`USING/WITH CHECK (user_id = auth.uid())`) her
user-owned tabloda vardır. Canlıda 12 tabloda doğrulandı (Red Team Wave 0):
12/12 cross-user yazma/okuma denemesi bloklandı.

### RLS-02 — Katalog tabloları yalnızca okunur; yazma service-role'e aittir
`subjects`/`topics` gibi global katalog tabloları `authenticated` rolüne
yalnızca `SELECT` politikası taşır (`read_all_authenticated`) — INSERT/
UPDATE/DELETE için hiçbir politika YOKTUR (RLS etkinken politikasız işlem
varsayılan olarak reddedilir). Yalnızca service-role (migration/seed) bu
tabloları değiştirebilir.

### RLS-03 — anon/authenticated grant'ları gerekli minimumdur; RLS ikinci hattır, TEK hat değildir
**Kök neden (Red Team C-02 — 2026-08-19'da KAPATILDI, bkz. durum tablosu):**
Supabase'in proje-seviyesi `ALTER DEFAULT PRIVILEGES` kurulumu `public`
şemasındaki HER tabloya `anon`/`authenticated` rollerine tam CRUD grant'ı
veriyor. Bu grant'lar `withRlsDb`'nin (`src/db/rls-client.ts`, `SET LOCAL
ROLE authenticated`) ÇALIŞMASI İÇİN GEREKLİDİR — `authenticated`,
tabloların sahibi `postgres` rolünün üyesi DEĞİLDİR (tersi doğru), bu
yüzden `REVOKE ALL ... FROM authenticated` production'ı kırar (bu Wave 1'de
ampirik olarak kanıtlandı — bkz. Backlog "C-02").

Asıl dış saldırı yüzeyi bu grant'ların KENDİSİ değil, Supabase Data API'nin
(PostgREST, `/rest/v1/*`) `public` şemasını EXPOSE ETMESİDİR — uygulama bu
API'yi (repo-wide grep ile doğrulandı: sıfır `.from(table)`/`.rpc()`
public-schema çağrısı) hiç kullanmaz, yalnızca Supabase Storage/Auth SDK'ları
kullanılır. **Kapanış yapıldı (2026-08-19):** Dashboard → Settings → API →
Exposed schemas'tan `public` kaldırıldı; canlıda doğrulandı —
`/rest/v1/settings|tasks|wrong_answers` hem anon hem authenticated bağlamda
HTTP 404 `PGRST205` döndürüyor ve hiçbir uygulama yolu kırılmadı.

**Grant'lar neden hâlâ duruyor:** yukarıda açıklandığı gibi `withRlsDb`
onlara bağımlıdır. Data API kapanışı dış yüzeyi ortadan kaldırır; grant'lar
ise iç (sunucu-taraflı, `SET LOCAL ROLE authenticated`) yolun çalışması için
gereklidir. İkisi farklı katmanlardır ve RLS her ikisinde de yürürlüktedir.

**Wave 1'de eklenen ikinci savunma katmanı:** `settings.last_refresh_date`/
`last_refresh_attempt_at` (cron fairness state) için `authenticated`'in
tablo-seviyeli `UPDATE`'i kaldırılıp yalnızca `updateSettingsCore`nun
gerçekten yazdığı 6 kolona (`exam_date, target_net_total, target_nets,
daily_review_cap, sr_debt_threshold, theme`) kolon-seviyeli `UPDATE` verildi
(migration 0031+0032). Bu, PostgREST kapatılana kadar cron scheduler
manipülasyonunu (Red Team T11) SQL seviyesinde kapatır.

**Ders (gelecekteki her yeni tablo için):** kolon-seviyeli bir `REVOKE`,
tablo-seviyeli bir `GRANT` varken TEK BAŞINA etkisizdir — Postgres bunları
BAĞIMSIZ ayrıcalık kümeleri olarak değerlendirir. Belirli kolonları
kısıtlamak isteyen her yeni migration önce tablo-seviyeli grant'ı kaldırıp
sonra izin verilen kolonlara açıkça `GRANT` vermelidir (bkz. migration
0032'nin kod-içi notu, ampirik kanıt).

---

## FK / Fonksiyon

### FK-01 — Parent-child ilişkileri composite ownership FK ile kurulur
Bir child satırın (`task_id`, `topic_id`, ... gibi) işaret ettiği parent
satır, child'la AYNI `user_id`ye sahip olmak ZORUNDADIR — bu, tek-kolonlu
bir FK ile DEĞİL, `(child_id, user_id) → parent(id, user_id)` composite
FK'siyle DB seviyesinde ZORLANIR. Uygulama katmanının "client-supplied
foreign id'yi doğrulamayı unutması" ihtimaline karşı yapısal garanti.

**Kanıt:** migration 0026 — 8 ilişki composite FK'ye geçirildi; Red Team
Wave 0'da 4 ayrı "child-to-victim-parent" denemesi (23503/23502) bloklandı.

### CRON-01 — Cron kimlik bilgisi sabit-zamanlı karşılaştırılır ve asla loglanmaz
Cron endpoint'inin kimlik doğrulaması, secret'a bağlı gözlemlenebilir bir
string karşılaştırması KULLANMAZ. Her iki taraf önce sabit boyutlu bir
digest'e indirgenir, sonra `crypto.timingSafeEqual` ile karşılaştırılır.

**Garanti edilen (kesin kapsam):** karşılaştırmanın kendisi, secret'ın
ön-eki eşleştikçe erken çıkmaz — "ilk N byte doğru" bilgisi zamanlamayla
sızmaz; ve digest'ler her zaman eşit boyutlu olduğu için `timingSafeEqual`
uzunluk farkından throw edemez.

**Garanti EDİLMEYEN (bilinçli olarak abartılmıyor):** hash'leme süresi
saldırgan-kontrollü girdinin uzunluğuna bağlı kalır; operasyonun TAMAMI
"girdi uzunluğundan bağımsız" değildir. Bu, secret'ın kendisi/ön-eki veya
eşitlik hakkında bilgi vermez — yalnızca saldırganın zaten bildiği istek
boyutunu yansıtır. Genel kaynak sınırı HTTP/runtime header boyut
limitlerinden gelir; bu bir rate-limiter değildir.

Ne beklenen ne sağlanan kimlik bilgisi, ne de türetilen hash HİÇBİR ZAMAN
loglanmaz. Yetkisiz denemeler minimal, güvenli, yapılandırılmış tek satırla
kaydedilir (olay adı + route + zaman) — saldırgan-kontrollü header'lar
saklanmaz. Bu bir rate-limit/SIEM DEĞİLDİR; o katman ölçüm gerektirdiğinde
ayrıca değerlendirilir.

**Kanıt (Wave 2, C-09):** `app/api/cron/nightly/route.ts`
(`isAuthorizedCronRequest`) + `__tests__/cron-auth.test.ts` (geçerli/
geçersiz/eksik kimlik, farklı uzunluklarda throw etmeme, log'da secret
bulunmaması). Scheduler mantığına DOKUNULMADI.

### FN-01 — SECURITY DEFINER fonksiyonlarda search_path='' + şema-nitelikli referans + EXECUTE revoke
Yükseltilmiş bağlamda çalışan HER fonksiyon: `SET search_path = ''`,
gövdesindeki tüm nesne referansları tam şema-nitelikli, ve `PUBLIC`/
`anon`/`authenticated`'dan `EXECUTE` açıkça revoke edilir (yalnızca
`postgres`/`service_role` çağırabilir — trigger fonksiyonları için bu
zaten "yalnızca trigger olayıyla çağrılabilir" garantisinin ÜZERİNE
eklenen ikinci bir katmandır).

**Kanıt:** `handle_new_user()`, `invalidate_topic_mastery()`,
`trg_ss_invalidate_mastery()` ve 5 diğer mastery-invalidation fonksiyonu —
hepsi bu deseni taşıyor (migration 0022/0027/0028/0029). Red Team Wave 0'da
`invalidate_topic_mastery(kurban, topic)` doğrudan RPC denemesi 42501 ile
bloklandı.

**Wave 2 (C-12) genişletmesi — SECURITY INVOKER fonksiyonlar da dahil:**
`search_path` sertleştirmesi artık yalnızca DEFINER fonksiyonlar için
değil, `public` şemasındaki TÜM özel fonksiyonlar için geçerlidir.
Migration 0033 kalan 6 INVOKER fonksiyonu (`app_today`,
`trg_set_updated_at`, `trg_task_completed_at`, `trg_topic_create_sr`,
`trg_wa_create_sr`, `trg_wa_resolve`) `SET search_path = ''` + tam şema
nitelemesiyle güncelledi; 5 trigger fonksiyonundan `anon`/`authenticated`
EXECUTE'u kaldırıldı. Sonuç: 6 `function_search_path_mutable` advisor
uyarısının tamamı kapandı.

**ÖNEMLİ İSTİSNA — `app_today()` grant'ları KORUNUR:** `exams.date`,
`program_days.date` ve `study_sessions.date` kolonlarının DEFAULT'u
`app_today()`tir ve kolon DEFAULT'ları INSERT'i yapan rolün bağlamında
değerlendirilir. `authenticated`ten EXECUTE alınırsa `withRlsDb` üzerinden
yapılan her INSERT kırılır. Bu nedenle bu fonksiyonun EXECUTE grant'ı
bilinçli olarak dokunulmadan bırakılmıştır (yalnızca bugünün tarihini
döndürür — hassas veri yok). Bu, "her fonksiyondan EXECUTE'u kaldır"
kuralının ölçümle bulunmuş meşru istisnasıdır.

---

## Süreç (Process)

### MIG-01 — Uygulanmış migration dosyaları byte-immutable'dır
Bir migration HERHANGİ bir paylaşılan/canlı veritabanına uygulandıktan
sonra dosyası **değiştirilemez** — SQL'i de, yorumları da. Her düzeltme
YENİ bir forward migration ile yapılır.

Yalnızca "DDL değişmedi, sadece yorum düzelttim" gerekçesi bu kuralı
gevşetmez: migration dosyasının içeriği `drizzle.__drizzle_migrations`
tablosundaki `hash` sütununa girer, dolayısıyla dosyayı düzenlemek
repo ile canlı DB'nin kaydı arasında sessiz bir sapma yaratır.

**Süreç olayı (2026-08-18, Wave 1):** `0031_refresh_scheduler_column_grant_
hardening.sql` canlıya uygulandıktan SONRA, aynı turda yorumları düzenlendi
(DDL statement'ı değişmedi). Bu, MIG-01'in ihlaliydi ve bu invariant'ın
yazılmasına sebep oldu. Ölçülen etki:

- Dosyanın güncel sha256'sı ile `drizzle.__drizzle_migrations`'daki kayıtlı
  hash ARTIK FARKLI (ikisi de ölçülerek doğrulandı).
- Bu sapma gelecekteki migration'ları KIRMAZ: `drizzle-orm`'un migrator'ı
  (`node_modules/drizzle-orm/pg-core/dialect.js`) hangi migration'ın
  uygulanacağına yalnızca `created_at`/`folderMillis` KARŞILAŞTIRMASIYLA
  karar verir, hash'i doğrulama amacıyla KULLANMAZ (kaynak okunarak +
  temiz bir no-op `npm run db:migrate` koşusuyla ampirik olarak
  doğrulandı).
- Bu nedenle rollback GEREKMEZ. 0031 bir daha DÜZENLENMEZ — kalıcı kayıt
  olarak olduğu gibi bırakılır.

**Bu olaydan çıkan kural:** 0031'in yorumundaki "bu düzeltme etkisizdi,
gerçek düzeltme 0032'de" notu, doğru düzeltmenin yapılış ŞEKLİNİN de örneği
olmalıydı: yeni bir migration (0032) yazıldı — ama eski dosyaya da
dokunuldu. Bundan sonra yalnızca ilki yapılır.

---

## Test Ortamı İzolasyonu

### TEST-01 — Mutasyon içeren otomatik testler varsayılan olarak PRODUCTION'ı asla hedeflemez

Mutasyon içeren (DB yazan, Auth kullanıcısı oluşturan, Storage'a yükleyen)
her entegrasyon testi, `src/db/__tests__/test-env.ts`'teki merkezi guard'dan
geçmek ZORUNDADIR. Guard, entegrasyon test process'inin `setupFiles`
aşamasında (`src/test/vitest-setup.integration.ts`), HERHANGİ bir test
dosyası (ve onun `@/db/client`/`@supabase/supabase-js` importları) yüklenmeden
ÖNCE çalışır ve şu durumlarda THROW eder (hiçbir DB/Auth/Storage bağlantısı
kurulmadan tüm koşuyu iptal eder):

- `KPSS_TEST_ENV=true` açık işareti yoksa,
- `TEST_SUPABASE_URL` / `TEST_SUPABASE_ANON_KEY` / `TEST_SUPABASE_SERVICE_ROLE`
  / `TEST_DATABASE_URL`'den biri eksikse,
- çözülen `TEST_SUPABASE_URL` proje referansı bilinen PRODUCTION referansıyla
  (`kqovzwfxnwrjhzqddpoc`, sabit liste) EŞLEŞİYORSA,
- çözülen referans, ortamda mevcutsa `NEXT_PUBLIC_SUPABASE_URL`
  (production) ile AYNIYSA (sabit listenin eskimesine karşı ikinci,
  dinamik savunma katmanı).

Guard geçerse, üretim kodunun zaten okuduğu genel adları (`DATABASE_URL`,
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE`) doğrulanmış TEST_* değerleriyle doldurur
(`applyTestEnvironment()`) — böylece `@/db/client.ts`, `@/lib/env.ts` gibi
mevcut production kodu HİÇ DEĞİŞTİRİLMEDEN, test process'i içinde her zaman
izole TEST projesine bağlanır. Bu, `test-db.ts`'nin merkezi helper'larını
KULLANMAYAN entegrasyon dosyalarını (ör. `db` singleton'ını doğrudan import
edenler) da kapsar — koruma dosya-bazlı değil process-bazlıdır.

Birim testleri (`*.test.ts`, `.integration.` içermeyenler) `vitest.config.ts`
üzerinden çalışır ve `*.integration.test.ts` dosyalarını `exclude` ile hariç
tutar — Supabase'e hiç dokunmaz, `npm run test`/`test:unit`.

**Kanıt (2026-08-20):** `npm run test:integration` (gerçek `.env.test.local`
olmadan) çalıştırıldığında, 48 entegrasyon dosyasının TAMAMI setup
aşamasında guard hatasıyla FAIL oldu — "0 test çalıştı" (hiçbir test body'si
hiç başlamadı). `src/db/__tests__/test-env-guard.test.ts` (birim suite'te,
gerçek Supabase olmadan) guard mantığının PRODUCTION referansını, eksik
alanları ve eksik işareti gerçekten reddettiğini kanıtlar.

**Bilinçli olarak eklenmeyen:** "canlıya karşı çalıştırmaya izin ver"
override bayrağı (ör. `ALLOW_LIVE_DB_TESTS`). Artık ayrı, izole bir TEST
projesi mevcut olduğundan böyle bir override için meşru bir ihtiyaç
belirlenmedi; eklenmesi yalnızca fail-closed duruşu zayıflatırdı.

### TEST-02 — Disposable test kaynakları fixture-kapsamlıdır ve açıkça temizlenir

`createTestAuthUser()`/`deleteTestAuthUser()` (test-db.ts) her zaman gerçek,
benzersiz bir `auth.users` satırı (Admin API, e-posta gönderilmeden)
oluşturur/siler; hiçbir DB temizlik kodu global `UPDATE`/`DELETE`
kullanmaz — her zaman tam fixture id'siyle (`.id` veya `user_id`) kapsamlanır
(mevcut testler taranarak doğrulandı, C-07 Bölüm 8).

**Ek katman (2026-08-20):** `deleteTestAuthUser()` artık PRODUCTION
`OWNER_USER_ID`'ye karşı sabit bir denylist assertion'ı içerir
(`assertNotProductionOwnerId`, test-env.ts) — proje-ref izolasyonu (TEST-01)
zaten tek başına yeterli olsa da, hangi projeye bağlı olunursa olunsun bu
belirli kimliğe karşı hiçbir yıkıcı test işlemi çalıştırılamaz.

### TEST-03 — Test ortamı migration'lardan + migration-dışı seed'den reprodüklenebilir, PRODUCTION dump'ından DEĞİL

İzole TEST projesi PRODUCTION'ın bir dump/restore kopyası DEĞİLDİR:
`auth.users`, session/refresh token, herhangi bir kullanıcıya-ait tablo veya
owner verisi TEST projesine ASLA kopyalanmaz. Bootstrap sırası: taze proje →
`0000`'dan mevcut son migration'a kadar TÜM migration dosyaları (Supabase
`apply_migration` aracıyla, hiçbiri DEĞİŞTİRİLMEDEN — MIG-01) → yalnızca
global katalog seed'i (`subjects` 6 satır + `topics` 104 satır — kullanıcıya
özel `program_days`/`tasks`/`settings` YOK, çünkü `ensureProgramProvisioned()`
bunları disk üzerindeki JSON'dan disposable test kullanıcıları için anlık
üretir) → entegrasyon testleri.

**Kanıt (2026-08-20):** `kpss-os-test` projesi (ref `phdjqdsylbouexulzbjj`,
free plan, $0/ay — `confirm_cost` ile doğrulandı) oluşturuldu; 34 migration
dosyasının tamamı 8 grupta uygulandı (`{"success":true}` × 8); şema
doğrulaması PRODUCTION'daki 47 tabloyla birebir eşleşti (isim + RLS
durumu); `get_advisors` yalnızca content-katalog tablolarında (kullanıcı
verisi taşımayan) INFO seviyesi "RLS enabled no policy" uyarıları döndürdü
— PRODUCTION'da da aynı, yeni bir sorun değil. Global katalog seed'i
(6 subjects + 104 topics, `docs/master-program/KPSS_OS_topics_v1_0.json`
kaynaklı) uygulandı ve doğrulandı (6/104/0-orphan).

---

## Servis Rolü ve Sırlar

### SEC-01 — Service-role yalnızca sunucuda; her kullanımında açık yetkilendirme
`SUPABASE_SERVICE_ROLE` yalnızca `server-only` işaretli modüllerde
(`lib/supabase/admin.ts`, `db/client.ts`) yaşar. Her kullanım yeri (hesap
silme, cron, migration/seed) kendi bağlamında NEDEN service-role gerektiğini
açıkça belgeler.

### SEC-02 — Restore-edilebilir yedekler auth/session materyali TAŞIMAZ
Nightly `pg_dump` (`nightly-backup.yml`) yalnızca `public` şemasını
kapsar (`--schema=public`) — `auth` (users/sessions/refresh_tokens) ve
`storage` (kataloğu — dosyalar ayrı senkronize edilir) BİLİNÇLİ dışlanır.
Bir CI assertion adımı (dump'tan SONRA, upload'tan ÖNCE) bunu yapısal
olarak doğrular; ihlalinde job fail olur ve artifact YÜKLENMEZ.

**Kanıt (Wave 1, C-01):** migration gerektirmez, yalnızca workflow
değişikliği — sentetik dump'larla assertion mantığı doğrulandı (temiz
dump geçer, `auth.`/`storage.` içeren dump reddedilir).

**Kapanış (2026-08-21):** GitHub'daki `nightly-backup.yml` workflow'unun 45
geçmiş koşusunun TAMAMI, `pg_dump` hiç çalışmadan, konteynerin (`postgres:
17-bookworm`) varsayılan shell'i `set -o pipefail`'i desteklemediği için
(ilgisiz bir CI/ortam hatası) başarısız olmuş — bu nedenle eski
(şema-kapsamsız) formatta HİÇBİR `kpss-os-backup-*.sql.gz` artifact'ı hiç
üretilmemiş. Doğrulama: en eski (run #1), ortadaki (run #30) ve en yeni
(run #45) koşular Claude in Chrome ile tek tek incelendi — üçü de aynı
hatayla "Artifacts: —" gösterdi. Silinecek eski artifact YOK. Workflow
GitHub UI'den manuel DISABLED edildi (bkz. BACKUP-R1 — GitHub yedekleme
sisteminin kendisi bu nedenle güvenilir/işlevsel DEĞİLDİR, bu ayrı bir
backlog maddesidir).

### SEC-03 — NEXT_PUBLIC_ yalnızca gerçekten public değerler için
`lib/env.ts`teki Zod şeması tek doğruluk kaynağıdır. `NEXT_PUBLIC_`
prefix'i yalnızca Supabase anon key ve MapTiler public key gibi TASARIM
GEREĞİ client'a giden değerler için kullanılır.

---

## Girdi ve Kaynak

### IN-01 — Her client girdisi şema ile doğrulanır VE üst sınırlıdır
Zod `.safeParse()` yalnızca ŞEKLİ değil, ÜST SINIRI da doğrulamalıdır
(dizi uzunluğu, string uzunluğu). "Şema var ama `.max()` yok" IN-01 ihlalidir.

Bu invariant'ın somut uygulaması ve sınır türetimi için bkz. **BOUND-01**
(aşağıda) — `data-import.ts` dahil tüm kullanıcı-kontrollü girdiler Wave
2'de sınırlandırılmıştır.

### BOUND-01 — Kullanıcı-kontrollü her koleksiyon ve metnin AÇIK kaynak sınırı vardır
Her dizi `.max()`, her serbest metin uzunluk sınırı taşır; sınırlar
**adlandırılmış sabitlerdir** ve değerleri gerçek ürün ölçümlerinden
türetilir (uydurulmaz). Aşan girdi **sessizce kırpılmaz** — açık, güvenli
bir doğrulama mesajıyla reddedilir.

Ayrıca: bir çekirdek (`application/*`) fonksiyonu, kendi çağıranının şema
doğrulamasından geçtiğini VARSAYMAZ — kritik sınırlar çekirdekte de
tekrar uygulanır (ileride şemayı atlayan bir adapter eklenirse koruma
düşmesin).

**Kanıt (Wave 2, C-04/C-13):** `application/input-limits.ts` (girdi
alanları) ve `application/data-import.ts` (import dizileri + toplam satır
tavanı + `resnapshotDay` distinct-tarih tavanı). Sınır ve sınır+1 vakaları
`__tests__/input-bounds.test.ts`te ayrı ayrı test edilir. Türev tabanı:
canonical program 82 gün / 399 görev, canlı max 20 görev/gün, katalog 104
konu / 6 ders.

### EXPORT-01 — Senkron dışa aktarım sınırlıdır ve ASLA sessizce kısmi değildir
Kişisel veri dışa aktarımı ya **eksiksizdir** ya da **açıkça reddedilir**.
`LIMIT`li "kısmi yedek" üretmek yasaktır — bir yedeğin tek işlevi eksiksiz
geri yüklemedir; sessizce eksik bir dosya o işlevi kullanıcıya
hissettirmeden yok eder.

Export tavanı, import'un toplam tavanıyla **aynı sabitten türetilir** —
"export edilebilen her şey import edilebilir" round-trip garantisi böylece
yapısal olarak korunur.

**Kanıt (Wave 2, C-14):** `application/data-export.ts` — satır sayıları
tek COUNT round-trip'iyle önceden ölçülür, aşımda `Dışa aktarım çok
büyük: …` hatası atılır; `MAX_EXPORT_TOTAL_ROWS = MAX_IMPORT_TOTAL_ROWS`.

### IN-02 — Hiçbir kullanıcı-tetikli iş O(all users)/O(all rows) değildir
Nightly cron'un fair/bounded scheduler'ı (migration 0030,
`getPendingWorkItems`/`getRefreshCandidates`) bu ilkenin canlı örneğidir:
sabit `TOTAL_BATCH_LIMIT`/`REFRESH_BATCH_LIMIT`, fairness rotasyonu, soft
deadline. Yeni bir toplu-işlem endpoint'i eklenirken AYNI desen (bounded +
fair + idempotent) tekrarlanmalıdır — sınırsız `SELECT * FROM <tüm
kullanıcılar>` yasaktır.

---

## Çıktı

### ERR-01 / OUT-01 — Altyapı hataları ASLA istemciye olduğu gibi dönmez
Constraint adları, SQL metni, SQLSTATE, tablo/kolon adları, sağlayıcı
(Supabase/Storage/Auth) iç mesajları ve stack trace'ler kullanıcıya asla
gösterilmez. Ayrım nettir:

- **Beklenen domain/validation hatası** → mesaj korunur (UX bozulmaz).
- **Beklenmeyen altyapı hatası** → operasyona uygun sabit bir mesaja
  indirgenir; teşhis için sunucuda yapılandırılmış olarak loglanır
  (secret/token/parola/kullanıcı payload'ı ASLA loglanmaz).

Mekanizma bir **allowlist**tir, blocklist değil: yalnızca uygulamanın
kendi yazdığı bilinen-güvenli mesajlar geçer. Blocklist ("SQLSTATE
içeriyorsa maskele") gelecekteki bilinmeyen sağlayıcı metinlerinde
sessizce başarısız olurdu; allowlist fail-closed'dır.

**Kanıt (Wave 2, C-08):** `application/safe-error.ts` (`toSafeError`,
`DomainError`) — repo genelindeki 27 ham-hata dönüş noktasının tamamı bu
tek karar noktasına bağlandı. `__tests__/safe-error.test.ts` hem
maskelemeyi (Postgres constraint/uuid/Storage metinleri) hem anlamlı
mesajların korunduğunu hem de allowlist'in substring eşleşmesi OLMADIĞINI
test eder.

### OUT-02 — Kullanıcı içeriği HTML olarak render edilmez
`react-markdown` `rehype-raw` OLMADAN kullanılır — ham HTML her zaman
escape edilir. Gelecekte kullanıcı-üretilen içerik (post/comment, bkz.
SOCIAL-01) render edilirken AYNI kural geçerlidir: `dangerouslySetInnerHTML`
kullanıcı girdisiyle asla beslenmez.

---

## GELECEK SÖZLEŞMELER (henüz inşa edilmemiş özellikler)

Aşağıdaki maddeler **FUTURE CONTRACT**'tır — bugün uygulanacak kod DEĞİL.
İlgili özellik başlamadan önce karşılanmalıdır.

### AI-01 — AI bir yetkilendirme sınırı değildir
Model, "bu satır bu kullanıcının mı" sorusuna asla kendisi karar vermez —
DB/uygulama katmanı karar verir. Modele araç (tool) verilirse: her araç
`userId`yi SUNUCUDAN alır, modelin/client'ın ürettiği bir argümandan değil.

### AI-02 — AI otoritatif çalışma verisini onaysız değiştirmez
Model çıktısı `study_sessions`/`user_topic_progress`/`daily_metrics` gibi
otoritatif tablolara doğrudan yazılmaz — insan onayı veya ayrı bir öneri
tablosu (`ai_suggestion`) gerekir.

### GAME-01 — Client XP/ödül konusunda asla otorite değildir
Skor/XP/streak/ödül/tamamlanma SUNUCUDA, güvenilir girdilerden hesaplanır.
`UPDATE xp = clientSubmittedXp` deseni YASAKTIR.

### GAME-02 — Oyun session finalize idempotenttir
Bir `game_session` yalnızca BİR KEZ finalize edilir; tekrar çağrı aynı
sonucu döner, XP tekrar verilmez. Session sunucu-üretimli `id`/`nonce`
taşır, süresi dolan/zaten-finalize session finalize edilemez.

### SOCIAL-01 — Author identity her zaman server-derived
Bir post/comment'in `author_id`si request'ten asla alınmaz — oturumdan
türetilir (AUTH-01'in doğrudan uzantısı).

### SOCIAL-02 — Visibility/block kuralları hem feed'de hem doğrudan fetch'te uygulanır
Bir kullanıcı feed'de gizlenen bir içeriği `GET /post/{id}` ile doğrudan
çekerek görebiliyorsa bu bir SOCIAL-02 ihlalidir. Tek bir `can_view(viewer,
target)` fonksiyonu HER iki yolda da çağrılmalıdır.

### SOCIAL-03 — Hassas öğrenme analitiği varsayılan olarak public olmaz
Sosyal profil eklendi diye deneme netleri/soru geçmişi/streak otomatik
public olmaz. Varsayılan: private. Public'e açma kullanıcının açık
onayıyla, alan-bazlı opt-in ile olur.

### PAY-01 — Premium state doğrulanmış sağlayıcı event'lerinden türer
`premium = true` client'tan asla kabul edilmez. Webhook imza doğrulaması +
`unique(provider_event_id)` idempotency + out-of-order event handling
zorunludur.

### UPLOAD-01 — Nesne erişimi ownership/visibility kontrollüdür; anahtar sunucu üretir
Storage nesne yolu kullanıcı girdisinden (dosya adı dahil) asla türetilmez
— sunucu-üretimli, tahmin edilemez bir anahtar kullanılır. Private bucket +
kısa ömürlü signed URL (mevcut `wrong-answer-photos` deseni, bkz. AUTHZ-01
kanıtı) yeni her upload yüzeyi için varsayılan şablondur.

### RT-01 — Realtime taşımadır, yetkilendirme veri katmanındadır
Supabase Realtime RLS'i uygular — ama yalnızca RLS-01/RLS-03 doğruysa.
`public` şeması Data API'den kaldırılmadan (RLS-03) Realtime AÇILMAMALIDIR.

---

## C-16 — Knowledge Engine role-identity binding (P2-A ile CLOSED)

**Önceki durum (Wave 2 sonu):** `src/actions/knowledge-engine/governance.ts`/
`review.ts` `actingAs` rolünü, `actorId`/`approverId`/`proposedBy`
UUID'lerini **client'tan** alıyordu ve yalnızca "oturum var mı" kontrol
ediyordu (`requireAuthenticatedUser`) — HANGİ rolü taşıdığını
doğrulamıyordu (B-1, "role-to-identity binding", belgelenmiş IMPLEMENTATION
BLOCKED).

**Kapanış (P2-A, AUTHZ-02, 2026-08-21):** B-1 kapatıldı.
`profiles.ke_role` (migration 0034) + `requireKeRole()`/
`resolveKeRoleForUser()` (bkz. AUTHZ-02 yukarıda) sunucu-türetilmiş kimlik+rol
primitive'ini kurdu. `governance.ts`/`review.ts`teki HER export edilen
fonksiyon artık `requireKeRole()`ün döndürdüğü `{userId, role}`i kullanıyor
— client'ın gönderdiği hiçbir `actingAs`/`proposedBy`/`approverId`/
`reviewerId`/`actorId` alanı YOK (Zod şemasından tamamen kaldırıldı).
`transferOwnership`'in `fromOwnerId`/`toOwnerId`'si ve
`openSourceDefectEscalation`'ın `escalatedTo`'su BİLİNÇLİ OLARAK client
input olarak kaldı — bunlar çağıranın kimliği değil, sıradan varlık/routing
referanslarıdır.

**Kanıt:**

| Kontrol | Sonuç |
|---|---|
| Şema-seviyesi kanıt (`authz-contract.test.ts`, birim, 12 test) | **PASS** — hiçbir Server Action girdi şeması kimlik/yetki alanı içermiyor; sahte `actingAs`/`approverId`/`reviewerId` gönderimi parse sonrası sessizce düşüyor |
| İzole TEST projesi entegrasyon kanıtı (`authz.integration.test.ts`, 5 test) | **PASS**, 0 skip — rolsüz kullanıcı NULL döner (fail-closed), atanmış rol doğru çözülür, RLS cross-user okumayı DB seviyesinde engeller, bilinmeyen kullanıcı NULL döner, DB-türetilmiş rolle izin verilen işlem gerçekleşir |
| Mevcut governance/review regresyon testleri | **PASS** (değişmedi — `.core` katmanı aynı sözleşmeyi koruyor) |
| Tam entegrasyon suite'i | **PASS** — 49 dosya / 311 test, 0 skip, 0 fail |
| Production migration 0034 | **PASS** — yalnızca şema (yeni enum + nullable kolon), veri mutasyonu YOK |
| Owner KE-role bootstrap | **PASS** — tek seferlik, kapsamlı `UPDATE ... WHERE user_id = <bilinen owner UUID'si>` (migration'a GÖMÜLMEDİ, uygulama yetkilendirme mantığında `if userId === ...` YOK), owner'a `governance_board` atandı, tam olarak 1 satır etkilendi |
| Owner application data (migration + bootstrap sonrası) | **UNCHANGED** — subjects=6, topics=104, orphan=0, owner_settings=1, owner_program_days=82, owner_tasks=586, auth_users=1; yalnızca beklenen `ke_role` alanı değişti |

**Kapsam dışı bırakılan (bilinçli, sonraki sprint):** KE'nin gerçek bir
sayfa/route'a bağlanması ("KE page wiring") bu sprintin kapsamı DIŞINDADIR.
Rol-kimlik temeli artık var, ama KE modülleri hâlâ build grafiğinde hiçbir
sayfadan import edilmiyor — bağlanmaları ayrı bir sprintin konusudur.

**C-16 = CLOSED** (role-identity binding foundation). KE page-wiring ayrı,
gelecekteki bir bulgu/sprint olarak ele alınmalıdır — bu belge o zaman
yeniden değerlendirilecektir.

### P2-B — Knowledge Engine backend gap kapanışı (2026-08-21)

P2-A'nın kurduğu rol-kimlik temeli üzerine, önceden IMPLEMENTATION BLOCKED
olan governance operasyonlarından backend-tamamlanabilir olanlar kapatıldı.
Bu, C-16'nın kendisini DEĞİŞTİRMEZ (yetkilendirme sınırı zaten kapalıydı) —
yalnızca o sınırın ARKASINDAKİ işlevselliği tamamlar.

**COMPLETE olan (gerçek DB'ye karşı kanıtlı):**
- `advanceRfcStage` (geçerli aşama geçişi) — `GovernanceRepository.
  updateRfcStage` eklendi, `rfc.stage` artık kalıcı kılınıyor. (P2-B.1'de
  koşullu/compare-and-swap hale getirildi — bkz. aşağıdaki alt bölüm.)
- `grantException` — `GovernanceRepository.findValidationRuleOverridable`
  eklendi; kural yoksa veya non-overridable ise tipli bir ret döner
  (`rule_not_found`/`non_overridable_rule`), onaylanırsa append-only kayıt +
  audit log yazılır. (P2-B'de bu iki yazım BAĞIMSIZ, transaction'sız iki
  çağrıydı — P2-B.1 bunu gerçekten atomik hale getirdi, bkz. aşağıda.)
- `grantOverride` — aynı denetim, ama frozen dönüş tipi (`Promise<
  OverrideRecord>`, Result SARMALAMAZ) gereği non-overridable/bulunamayan
  kuralda THROW eder (Result'a zayıflatılmadı). Aynı P2-B.1 atomiklik
  düzeltmesine tabidir.

**KASITLI OLARAK hâlâ IMPLEMENTATION BLOCKED:**
- `transferOwnership` — kök neden ARTIK "repository metodu yok" değil
  (`block.unit_owner_id`/`domain_owner_id` zaten var); asıl engel: (1)
  frozen `entityRef: string` HANGİ KE tablosuna (block/concept/fact_node/
  page/learning_objective) işaret ettiğini ayırt etmiyor, (2) Content Spec
  §18.5'in tek bağlayıcı kuralı dar bir unit→domain HALEFİYET kuralı,
  `transferOwnership`in jenerik iki-taraflı imzasıyla birebir eşleşmiyor.
  Jenerik bir sahiplik-devri sistemi İCAT ETMEK yerine (yasak), bu
  netleşene kadar güvenli tarafta kalınır — NEEDS SCHEMA/DESIGN FOUNDATION.
- Review dört-göz kuralı (`reviewer_is_author`) — hiçbir Sprint 1 tablosu
  content YAZARINI (owner'dan ayrı bir RACI rolü) saklamıyor; canonical bir
  author alanı olmadan uydurma bir alan karşılaştırması yapılmadı.
- Review EN-1/2/5/6/7 ve EX-2..EX-6 — Validation Engine self-check, AI
  pre-validation, Duplicate Prevention Check, Acceptance Criteria/DoD/
  human-approval-record alt sistemleri bu sprintte YOK; fail-closed kalır
  (uydurulmadı). EX-1/EX-7 ZATEN gerçek `ValidationService`i çağırıyordu —
  bu P2-B'de DEĞİŞMEDİ, zaten doğruydu.

**Kapsam dışı (P2-B'nin dokunmadığı, önceden var olan, ayrı gap'ler):**
concept lifecycle (rename/merge/deprecate), graph fan-out, fact-node
dependents, AI grounding/derivation, learning_objective validation — bunlar
P2-A'nın yorumlarında ADI GEÇMEDİ, ayrı ve önceden var olan backend
boşluklarıdır, bu sprintin taradığı/kapattığı yüzey değildir.

Kanıt: `governance.service.unit.test.ts` (10, saf birim), `governance.
integration.test.ts`/`review-governance.service.integration.test.ts`/
`validation-review-governance.repository.integration.test.ts` (izole TEST
projesine karşı, gerçek DB) — tam entegrasyon suite'i 49 dosya/317 test,
0 skip, 0 fail (2 ardışık koşu).

### P2-B.1 — Governance mutasyonlarının atomiklik/eşzamanlılık kapanışı (2026-08-21)

Final denetim, P2-B'nin `grantException`/`grantOverride`/`advanceRfcStage`
için iddia ettiği atomiklik/eşzamanlılık güvencelerinin GERÇEKTEN kanıtlanmadığını
buldu. Doğrulama (varsayım DEĞİL, gerçek DB'ye karşı ölçüm) şunu gösterdi:

- `grantException`/`grantOverride` P2-B'de `appendException`/`appendOverride`
  ve `appendAuditLog`i İKİ BAĞIMSIZ, transaction'sız repository çağrısı
  olarak yapıyordu (`tx` hiç geçirilmiyordu) — audit log yazımı başarısız
  olsa bile exception/override kaydı KALICI kalabilirdi. Yukarıdaki P2-B
  bölümünün "tek işlemde yazılır" ifadesi bu nedenle YANLIŞTI (düzeltildi).
- `advanceRfcStage` oku (`findRfcById`) → doğrula → yaz (`updateRfcStage`)
  arasında bir TOCTOU/lost-update penceresi taşıyordu: iki eşzamanlı istek
  AYNI `current`i okuyup İKİSİ DE geçerli bir geçiş doğrulayabilir, ikisi de
  yazabilirdi (son yazan kazanır, sessiz veri kaybı).

**Düzeltme (yeni framework/kilit İCAT EDİLMEDİ — yalnızca var olan `db.
transaction()`/`resolveExecutor`/`KeTransaction` mekanizması kullanıldı):**

1. `GovernanceRepository.updateRfcStage` imzası `(id, stage)` → `(id,
   expectedStage, newStage): Promise<boolean>` olarak değiştirildi.
   Drizzle gerçeklemesi koşullu güncelleme yapar: `UPDATE rfc SET stage=...
   WHERE id=... AND stage=expectedStage RETURNING id` — etkilenen satır
   sayısı sıfırsa (başka bir yazar araya girmiş) `false` döner.
   `GovernanceService.advanceRfcStage` bunu kontrol eder; `false` ise yeni
   tipli `RfcRejected` varyantı (`{ reason: "stale_state", expectedFrom,
   to }`) döner — asla sessizce üzerine yazmaz, asla "başarılı" dönmez.
2. `grantException`/`grantOverride`, `appendException`/`appendOverride` +
   `appendAuditLog` çağrılarını `db.transaction(async (tx) => {...})`
   içinde SARDI, `tx`i her iki repository çağrısına da geçirir. Öndeki
   `findValidationRuleOverridable` okuması KASITLI OLARAK transaction
   DIŞINDA kalır: `validation_rule` kalıcı/append-only katalog verisidir
   (bu operasyon dahil hiçbir yol onu mutasyona uğratmaz), bu yüzden okuma
   ile yazma arasında bir TOCTOU riski yoktur.

**Doğrulama (gerçek DB'ye karşı, izole TEST projesi):**
- `grantException atomikliği` — audit_log yazımı bir PK çakışmasıyla
  kasıtlı olarak başarısız kılındı; hem exception_record hem audit_log'un
  TAMAMEN geri alındığı (ikisi de yok) doğrulandı. **PASS**
- `grantOverride atomikliği` — aynı desen, override_record için. **PASS**
- `advanceRfcStage` stale-write koruması — repository seviyesinde
  `updateRfcStage`in gerçek eşzamanlı `Promise.all` çağrısı altında
  deterministik olarak tam bir `true`/`false` ayrımı ürettiği (satır
  bozulmadan) doğrulandı; servis/action seviyesinde de aynı eşzamanlı
  senaryo altında tam olarak bir yazıcının kazandığı, DB durumunun asla
  bozulmadığı doğrulandı (kaybedenin ret nedeni zamanlamaya göre
  `stale_state` veya `invalid_stage_transition` olabilir — ikisi de
  güvenlidir, bkz. test yorumu). **PASS**
- Birim seviyesinde (sahte repository, gerçek DB YOK): orkestrasyonun
  (iki append'in AYNI transaction handle'ını aldığı) ve audit adımı
  başarısız olduğunda hatanın YUTULMADIĞININ (mock `db.transaction`
  callback'i reddederse çağrı da reddedilir) kanıtı — gerçek Postgres
  ROLLBACK kanıtı BURADA DEĞİL, yukarıdaki DB-seviyesi testlerdedir.

**Duplicate-grant semantiği (Section 9):** `Governance.md` §14 ve
`Validation_Rules.md` §12 incelendi — aynı kural+kapsam için zaten aktif
(süresi dolmamış) bir istisna/override varken ikinci bir istisna/override
talep edilirse ne olacağını tanımlayan HİÇBİR normatif metin yok.
**DUPLICATE-GRANT SEMANTICS = UNSPECIFIED.** Spec'in susmasından bir
benzersizlik kısıtı UYDURULMADI; mevcut invariant'lar bu davranıştan
etkilenmiyor, bu P2-B.1'i BLOKE ETMİYOR.

Kanıt: `governance.service.unit.test.ts` (15, saf birim — 5 yeni: stale_state
+ orkestrasyon/failure-injection x4), `governance.integration.test.ts`/
`validation-review-governance.repository.integration.test.ts` (izole TEST
projesine karşı, gerçek DB — 5 yeni test) — tam suite: unit 533/533 (0 fail),
entegrasyon 49 dosya/322 test, 0 skip, 0 fail (2 ardışık koşu). TEST
projesi temizliği doğrulandı (`validation_rule`=91 canonical, VAL-9xxx/rfc/
adr/exception_record/override_record/audit_log leftover=0). Production'a bu
görev boyunca SIFIR yazım (yalnızca read-only doğrulama sorguları çalıştı).

**Knowledge Engine'in TAMAMI TAMAMLANMIŞ DEĞİLDİR** — yalnızca yukarıdaki
COMPLETE listesi. KE page-wiring, kapsam dışı bırakılan öğeler ve önceden
var olan diğer backend boşlukları hâlâ ayrı, gelecekteki çalışmadır.

### P2-C — Knowledge Engine içerik yaşam döngüsü kapanışı (2026-08-24)

P2-A/P2-B/P2-B.1/P2-B.2'nin dokunmadığı, önceden var olan içerik yaşam
döngüsü (concept/fact-node/graph fan-out/generic status geçişi) boşlukları
tarandı ve backend-tamamlanabilir olanlar kapatıldı. Governance/review/
authz/test-fixture yüzeyi bu sprintte YENİDEN AÇILMADI.

**COMPLETE olan (gerçek DB'ye karşı kanıtlı):**
- `ConceptLifecycleService.rename` — `ConceptRepository.
  updateCanonicalNameIfCurrent` (koşullu, `GovernanceRepository.
  updateRfcStage` ile aynı desen) eklendi; kanonik ad günceller, eski ad
  otomatik `alias` olur, hepsi tek transaction'da (append-only lifecycle
  event ile birlikte). **Ek doğrulama (aynı sprint, ayrı denetim turu):**
  ilk implementasyon KOŞULSUZ bir `updateCanonicalName` kullanıyordu — iki
  eşzamanlı rename aynı eski adı okuyup iki farklı yeni ada geçmeye
  çalışırsa "son yazan kazanır" sessiz veri kaybı mümkündü. Koşullu yazıma
  geçirildi; gerçek DB'ye karşı eşzamanlılık testi (barrier ile her iki
  okumanın da aynı ana denk gelmesi zorlanarak) kaybedenin GÜVENLİ şekilde
  reddedildiğini kanıtladı — kaybeden ya `updateCanonicalNameIfCurrent`in
  CAS uyumsuzluğuyla ya da (aynı eski ad ikisi de alias eklemeye
  çalıştığından) `concept_alias` tekillik kısıtıyla reddedilir; hangisi
  olduğu zamanlamaya bağlıdır, ikisi de güvenlidir (final ad kazananın
  değeridir, kaybedenin alias/event'i kalıcı olmaz).
- `ConceptLifecycleService.deprecate` — `ConceptRepository.
  updateStatusIfCurrent` (koşullu, `GovernanceRepository.updateRfcStage`
  ile aynı desen) eklendi; durum + lifecycle event tek transaction'da.
- `ConceptLifecycleService.redirect` — M-09 (döngüsüz, ≤1 sıçrama) artık
  GERÇEKTEN denetleniyor: önceden HİÇ denetim yapmayan kör bir upsert'ti.
  Zaten var, zaten birim test edilmiş saf `classifyRedirectProposal`/
  `resolveRedirectChain` (`domain/knowledge-engine/lifecycle-invariants.ts`)
  devreye alındı — döngü reddedilir, çok-sıçramalı zincir otomatik
  düzleştirilir (A→B→C yerine A→C yazılır). Kapsam dışı (belgelenmiş):
  `from`a zaten işaret eden başka satırların geriye dönük düzleştirilmesi.
- `FactNodeRepository.dependentsOf` + `GraphService.factFanOut` — arayüz
  dönüş tipi düzeltildi (`FactNodeId[]` → `BlockId[]`, Sprint 0/2 arayüz
  kusuruydu, kendi belgesiyle çelişiyordu); `block_fact_ref` üzerinden
  gerçek sorgu (şema değişikliği YOK, tablo zaten vardı).
- `LifecycleService.transition` — `concept`/`block`/`page` için GERÇEK
  kalıcılık: `ConceptRepository`/`BlockRepository`/`PageRepository.
  updateStatusIfCurrent` (koşullu). `InvalidTransition`e `stale_state`
  eklendi (P2-B.1'in `RfcRejected`iyle AYNI desen) — iki eşzamanlı istek
  aynı `from` varsayımına göre geçerli bir geçiş doğrulasa bile yalnızca
  biri kalıcı kılabilir, gerçek DB'ye karşı `Promise.all` ile kanıtlandı.

**KASITLI OLARAK hâlâ IMPLEMENTATION BLOCKED / fail-closed:**
- `ConceptLifecycleService.merge` — "kaybedene bağlı TÜM referanslar
  kazanana taşınır" (§7.5) tek bir atomik sözleşmedir; bu, `fact_node`,
  `block_concept`, `glossary_entry` VE (frozen Sprint 0 repository setinde
  hiç YER ALMAYAN) `learning_objective` üzerinde UPDATE/repoint metotları
  gerektirir — **DÖRDÜNÜN DE HİÇBİRİNDE bu metot yok** (yalnızca
  `learning_objective` değil; `block.repository.ts`/`glossary.repository.ts`
  ayrıca doğrulandı). Rename'in atomicity turu ardından YENİDEN denetlendi:
  `deprecate`/`redirect` artık ikisi de kendi başlarına atomik olduğundan
  "kaybeden deprecated + kazanana redirect" kısmı TEKNİK olarak
  yapılabilirdi, ama frozen arayüz merge'i TEK sözleşme olarak
  tanımladığından (üçünün TAMAMI), bir alt kümesini "merge tamamlandı"
  olarak dönmek referans taşınmamış çağıranları YANILTIRDI — bu ASLA kabul
  edilmez, operasyon TAMAMI bloklu kalır. İnterim: çağıran `deprecate`+
  `redirect`i ayrı ayrı çağırabilir (referans taşıma HARİÇ, test edilip
  doğrulandı) — hata mesajı artık bunu açıkça belirtir. **NEXT BACKEND GAP.**
- `LifecycleService.transition("fact_node:...")` /
  `("learning_objective:...")` — her iki tablonun şemasında da bir
  `status`/lifecycle kolonu YOK (doğrulandı: `fact-node.ts`/`learning-
  objective.ts`); bu bir "hangi tablo" belirsizliği değil, gerçek bir şema
  boşluğu (Category B). Migration bu sprintte "sadece kolaylık için"
  YARATILMADI (görev kuralı).
- `ValidationService.runForPhase("learning_objective:...")` — değişmedi;
  kök neden AYNI (`LearningObjectiveRepository` frozen Sprint 0'ın 10
  repository'si arasında hiç YOK — yeni bir repository/arayüz İCAT ETMEK
  "var olan zinciri tamamlamak"tan çok "yeni bir domain başlatmak"a
  yakındır, bu sprintte seçilmedi).
- `NoopDuplicateChecker`, `ai/grounding.ts`, `ai/derivation.ts` — değişmedi,
  Category C (Validation Engine similarity/AI altyapısına bağımlı).

**Duplicate/overlap semantiği:** `merge`in "referans taşıma" adımı için
tekrarlanan/örtüşen çağrı semantiği hiçbir frozen belgede tanımlanmaz —
`merge` zaten tamamen bloklu olduğundan bu şu an gözlemlenemez durumda;
`rename`/`deprecate`/`redirect` doğal olarak idempotent'tir (aynı hedefe
tekrar rename bir no-op'tur; `redirect`in `classifyRedirectProposal`si
tekrar çağrıları güvenle ele alır; `deprecate`in CAS'i zaten-deprecated
durumunda no-op olarak eşleşir).

Kanıt: 7 odaklı entegrasyon dosyası (concept/fact-node/graph service,
concepts/edges/blocks action, lifecycle-validation service) — 65/65 yeni/
güncellenen test PASS (rename atomicity/CAS-false/concurrency ek turu
dahil: CAS-false için ayrı, harici-müdahale ile deterministik olarak
zorlanan bir test — concurrency testinden bağımsız; barrier tabanlı
eşzamanlılık testi ardışık 5 koşuda flaky olmadığı doğrulandı; merge'in
interim workaround iddiası ayrıca test edilip doğrulandı).
Tam suite: unit 533/533 (0 fail, değişmedi), entegrasyon 50 dosya/345
test, 0 skip, 0 fail (2 ardışık koşu — arada, bu göreve TAMAMEN yabancı
bir P1-G refresh-scheduler soft-deadline zamanlama testinde bir kez
gözlemlenen izole flake, dokunulmadı, tekrar koşularda geçti). TEST
projesi temizliği doğrulandı: tüm disposable KE tabloları (concept/
concept_alias/concept_lifecycle_event/concept_redirect/fact_node/block/
block_fact_ref/page/rfc/adr/exception_record/override_record/audit_log)
leftover=0; canonical `validation_rule`=91, `subjects`=6, `topics`=104
(değişmedi). Production'a bu görev boyunca SIFIR yazım (yalnızca read-only
doğrulama sorguları çalıştı; production'daki mevcut concept/audit_log
satırları 2026-07-13 tarihli, C-07 öncesi kalıntı, bu görevle ilgisiz).

**Knowledge Engine'in TAMAMI TAMAMLANMIŞ DEĞİLDİR** — yalnızca yukarıdaki
COMPLETE listesi. `merge`, learning_objective validasyonu/repository'si, KE
page-wiring ve AI entegrasyonu hâlâ ayrı, gelecekteki çalışmadır.

### P2-D — Review yazarlık + dört-göz temeli (2026-08-24)

Overnight handoff'un iki karar paketinden biri (`review.ts`/`DrizzleReviewService`
`reviewer_is_author` dört-göz kontrolü) için AÇIK, çelişkisiz bir product/veri-modeli
kararı verildi: **yazarlık SÜRÜM BAZLI** (`block_version.created_by`, `block.
unit_owner_id`/`domain_owner_id` DEĞİL, orijinal blok yaratıcısı DEĞİL).

**COMPLETE olan (gerçek DB'ye karşı kanıtlı):**
- **Migration 0035** (`block_version_author`) — `block_version.created_by uuid`
  NULLABLE, FK YOK (KE şeması genelinde zaten var olan "actor referansı"
  deseni — `review_record.reviewer_id`/`audit_log.actor_id`/
  `concept_lifecycle_event.actor` ile AYNI; bir hesap silindiğinde içerik/
  denetim geçmişinin cascade silinmesini/bloklanmasını istemeyiz). Tarihi
  (migration öncesi) satırlar için `NULL` — UYDURULMADI (owner'a/mevcut
  kullanıcıya/sahte UUID'ye backfill YAPILMADI).
- **Yazım yolu** (`blocks.ts` → `blocks.core.ts` → `BlockService.createVersion`
  → `BlockRepository.insertVersion`) — `created_by` SUNUCU oturumundan
  (`requireAuthenticatedUser()`) gelir, `input`in (client şeması) bir parçası
  DEĞİLDİR; `createBlockVersionSchema` bu alanı hiç taşımaz, enjekte edilse
  bile yok sayılır (spoof direnci gerçek DB'ye karşı test edildi).
- **Dört-göz denetimi** (`DrizzleReviewService.submitOutcome`) — `contentRef`+
  `contentVersion` (review_record'un kendi "content+version" polimorfik
  sözleşmesi) İNCELENEN TAM SÜRÜMÜ tanımlar; `blockRepo.findVersion` ile o
  sürümün `created_by`si okunur (bloğun güncel sürümü/orijinal yaratıcısı
  DEĞİL). Frozen `InvalidReviewSubmission`e zaten var olan `reviewer_is_author`
  (aynı kişi) yanında yeni, dürüst bir `author_unknown` (bilinmiyor — tarihi
  NULL satır veya arama başarısız) varyantı eklendi; ikisi asla
  KARIŞTIRILMAZ. Yetki denetimi exit gate'ten ÖNCE çalışır (kim
  inceleyebilir, içerik ne kadar hazırdan bağımsızdır). Arama sürecindeki
  HERHANGİ bir hata (geçersiz biçim, var olmayan sürüm, DB hatası) da
  `author_unknown`e düşer — asla ham bir DB hatası çağırana sızmaz.
- **Doğrulanan üç çıktı (gerçek DB'ye karşı):** farklı yazar/reviewer → dört-göz
  GEÇER (kalan tek engel bu sprintte hep fail-closed olan exit gate);
  reviewer == yazar → `reviewer_is_author` ile REJECT; tarihi NULL yazar →
  `author_unknown` ile FAIL CLOSED.

**KASITLI OLARAK P2-D kapsamı dışı:**
- AI-üretilen sürümlerin provenance'ı — bu sprintte AI üretim yolu zaten
  YOK (Sprint 6/7), bu yüzden bir "AI sentinel kullanıcı" İCAT EDİLMEDİ;
  gelecekte AI yolu açıldığında bu ayrı bir karardır.
- `reviewer_is_author` DIŞINDAKİ diğer EX-2..EX-6/EN-1/2/5/6/7 kriterleri —
  DEĞİŞMEDİ, hâlâ aynı Sprint 3 alt-sistem eksikliği nedeniyle fail-closed.

Kanıt: `blocks.integration.test.ts`/`review.integration.test.ts`/
`block.repository.integration.test.ts`/`block-page.service.integration.
test.ts` (4 odaklı dosya, gerçek DB'ye karşı, migration 0035 TEST'e
uygulanmış) — 30/30 test PASS. Tam suite: unit 533/533 (0 fail,
değişmedi), entegrasyon 50 dosya/349 test, 0 skip, 0 fail (2 ardışık
koşu). Bu sırada, dört-göz artık exit gate'ten ÖNCE çalıştığından iki
ÖNCEDEN VAR OLAN test (`review.integration.test.ts`, `review-governance.
service.integration.test.ts`) `"block:x"` (var olmayan sahte ref) için
artık `exit_gate_not_passed` DEĞİL `author_unknown` bekleyecek şekilde
güncellendi — davranış regresyonu DEĞİL, yeni (daha erken/daha doğru)
bir gate'in beklenen sonucu. TEST projesi temizliği doğrulandı:
`block`/`block_version`/`review_record`/`concept` leftover=0, canonical
`validation_rule`=91 (değişmedi), `auth.users`/`profiles`=0. **Migration
0035 yalnızca TEST projesine uygulandı — PRODUCTION'A HENÜZ
UYGULANMADI**, production'a bu görev boyunca SIFIR yazım (yalnızca
read-only doğrulama sorguları).

### P2-D.1 — Pre-production kapanış: null-yazar create yolu + Blocks authz boşluğu (2026-08-24)

0035'i production'a uygulamadan ÖNCE yapılan son inceleme iki somut sınır
sorusu buldu; ikisi de KAPATILDI, migration 0035'te DEĞİŞİKLİK GEREKMEDİ.

**Bulgu 1 — yeni sürüm create yolu `createdBy: null` kabul EDİYORDU.**
`BlockService.createVersion`in girdi tipi (`CreateBlockVersionInput`)
doğrudan `Omit<BlockVersion, "createdAt">`den TÜRÜYORDU — okuma modelinin
nullable `createdBy`sini (tarihi satırlar için MEŞRU) doğrudan CREATE
sözleşmesine sızdırıyordu. Gerçek production yolu (`blocks.ts` →
`blocks.core.ts`) zaten her zaman server-derived, non-null bir kimlik
geçiyordu (hiçbir gerçek prod açığı YOKTU), ama SERVİS SÖZLEŞMESİNİN
KENDİSİ `createdBy: null` ile bir çağrıyı tip hatası olmadan kabul
ediyordu — ve bir test fixture'ı (P2-D'nin kendi TS-hata temizliğinden
kalma, `block-page.service.integration.test.ts`) tam olarak bunu
yapıyordu. **Kapatıldı:** `CreateBlockVersionInput` artık `BlockVersion`den
AYRI bir tip — `createdBy: UserId` (non-null) ZORUNLU; `BlockVersion.
createdBy` OKUMA için nullable KALIR (tarihi satırlar hâlâ meşru).
`DrizzleBlockService.createVersion`e ayrıca ÇALIŞMA-ZAMANI koruması
eklendi (`!input.createdBy` → throw) — TS tipi tek başına niteliksiz/JS
çağıranları durduramayacağı için. `BlockRepository.insertVersion`
BİLİNÇLİ OLARAK değiştirilmedi (repository katmanı ham persistence
primitive'idir, `BlockVersion`in tam okuma şeklini — nullable dahil —
kabul etmeye devam eder; iş kuralı SERVİS katmanına aittir).

**Bulgu 2 — `actingAs` client-facing kabul ediliyordu, `ke_role` çapraz
denetimi YOKTU.** `blocks.ts` (Blocks eylem yüzeyi — `createBlock`/
`createBlockVersion`/`submitBlockForReview`) yalnızca
`requireAuthenticatedUser()` kullanıyordu (oturum VARLIĞINI doğrular,
ROLÜ değil) — `governance.ts`/`review.ts`nin aksine (P2-A, `requireKeRole()`
ile KAPATILMIŞ). `actingAs` bir `z.enum(ROLE_VALUES)` olarak DOĞRUDAN
client girdisinden kabul ediliyordu, DB'deki `profiles.ke_role`e karşı
HİÇBİR çapraz denetim yoktu. İnceleme sonucu: `actingAs`in DEĞERİ hiçbir
serviste (`BlockService`/`LifecycleService`) yetki dallanması için
KULLANILMIYORDU (yalnızca log'landı — `actingAs === ...` biçiminde tek bir
koşul repo genelinde YOK) — yani bir rol DİĞERİNDEN daha fazla yetki
AÇMIYORDU. Ama daha temel bir boşluk vardı: `profiles.ke_role IS NULL`
olan (hiçbir KE rolü olmayan, ör. sıradan bir öğrenci) kimliği doğrulanmış
HERHANGİ bir kullanıcı, yalnızca geçerli BİR `actingAs` değeri seçerek
Block oluşturabilir/sürümleyebilir/review'e sunabilirdi — `requireKeRole()`
çağrılsaydı bu aynı kullanıcı fail-closed throw ile karşılaşırdı
(governance/review'de olduğu gibi). **Sonuç: Client-derived actingAs
authority = SPOOFABLE** (rol-ESKALASYONU değil, ROL-ÜYELİĞİ sahteciliği —
DB'de HİÇ rolü olmayan biri bile "bir rolüm var" diyerek mutasyon
yapabiliyordu). **Kapatıldı:** `blocks.ts`nin üç mutasyon fonksiyonu da
artık `requireKeRole()` kullanır (governance.ts/review.ts ile BİREBİR
aynı desen) — `actingAs` artık İSTEMCİDEN gelmez, `requireKeRole()`ün
döndürdüğü sunucu-türetilmiş `{userId, role}`den doldurulur.
`blocks.schema.ts` P2-A'nın iki-katman desenine (`*CoreSchema` — kimlik
alanlarını içerir, `blocks.core.ts`nin iç sözleşmesi — vs `*ActionSchema`
— client-facing, kimlik/yetki alanı YOK) taşındı.

**Kanıt:** `tsc`/`eslint` temiz. Unit 538/538 (533 + 5 yeni
`authz-contract.test.ts` vakası — 3 yeni Blocks `*ActionSchema`sının
şema-şekli döngüsü + 2 açık sahte-payload testi). Odaklı entegrasyon
(5 dosya, gerçek TEST DB'ye karşı): 43/43 PASS — `authz.integration.
test.ts`e eklenen (G) testi, GERÇEK DB-çözümlü bir rolün (`resolveKeRoleForUser`,
zaten (A)/(B)/(D)/(E)'de kanıtlı fail-closed primitive'i) `blocks.core.ts`
üzerinden doğru şekilde `actingAs`/`createdBy` olarak aktığını kanıtlar —
`requireKeRole()`ün fail-closed davranışını Blocks için TEKRAR
kanıtlamaz (bkz. C-16/P2-A, zaten kapalı — bu görev o kapanışı yeniden
AÇMADI). Tam suite: entegrasyon 50 dosya/351 test (349'dan +2), 0 skip,
0 fail (2 ardışık koşu). `npm run build` PASS. TEST projesi temizliği
yeniden doğrulandı: `block`/`block_version`/`review_record`/`concept`/
`auth.users`/`profiles` = 0, canonical `validation_rule` = 91
(değişmedi). Migration 0035 bytes'ı bu görevde SALT-OKUNUR yeniden
incelendi: tek satır, `ALTER TABLE "block_version" ADD COLUMN
"created_by" uuid;` — FK yok, default yok, backfill yok, başka hiçbir
ALTER/veri ifadesi yok; **şema DEĞİŞİKLİĞİ GEREKMEDİ**. Production'a bu
görev boyunca SIFIR yazım (yalnızca TEST projesine karşı okuma/yazma,
production'a yalnızca read-only doğrulama sorguları).

### P2-D.2 — Migration 0035 PRODUCTION'A UYGULANDI (2026-08-24)

P2-D/P2-D.1'in TEST'te tam doğrulanmış, kod-tamamlanmış hâli, açık kullanıcı
onayıyla production'a (proje `kqovzwfxnwrjhzqddpoc`, ad "kpss-os" — izole
TEST projesi `phdjqdsylbouexulzbjj`den AYRI, `list_projects` ile isim/
oluşturulma-tarihi üzerinden doğrulandı, yalnızca env-alias'a güvenilmedi)
uygulandı.

**Pre-flight (salt-okunur):** migration geçmişi yalnızca 0034'e kadardı
(0035 YOKTU). `block_version` 4 kolon (`created_by` YOKTU), 0 satır.
Fingerprint: `profiles`=1, `auth.users`=1, `block`=0, `rfc`=0,
`validation_rule`=91, tablo sahibi=`postgres`. Migration dosyası bytes'ı
uygulamadan hemen önce yeniden okundu — hâlâ TEK satır, TEK ifade.

**Apply:** `apply_migration` ile TAM OLARAK dosyadaki ifade, BİR KEZ,
manuel ek ALTER olmadan uygulandı.

**Post-apply doğrulama (salt-okunur):** migration geçmişi artık 0034+0035
içerir. `block_version.created_by`: `uuid`, `nullable=YES`, `default=NONE`,
FK=YOK (0 satır `information_schema.table_constraints`de eşleşme). Kolon
sayısı 4→5 (yalnızca beklenen tek kolon eklendi). Fingerprint YENİDEN
ÖLÇÜLDÜ, BİREBİR AYNI: `profiles`=1, `auth.users`=1, `block`=0, `rfc`=0,
`validation_rule`=91, tablo sahibi=`postgres` — hiçbiri değişmedi.
`block_version` satır sayısı: ÖNCESİ 0 → SONRASI 0 (production'da bu
tabloda henüz hiç satır yoktu; bu yüzden "tarihi satırlar `created_by`
NULL kalır" değişmezi bu spesifik apply'da GERÇEK VERİ üzerinde test
EDİLEMEDİ — tablo boştu — ama TEST projesinde zaten daha önce bu
değişmez ayrıca kanıtlanmıştı, bkz. P2-D'nin Outcome C testi). Sıfır
production test kullanıcısı, sıfır bootstrap, sıfır rol/owner mutasyonu.

**Migration 0035 artık globally applied + immutable.** Bir daha ASLA
düzenlenmeyecek; gelecekteki şema değişiklikleri 0036'dan başlar.

**Durum:** P2-D = COMPLETE, P2-D.1 = COMPLETE, P2-D.2 = COMPLETE.
Migration 0035: TEST = APPLIED, PRODUCTION = APPLIED.

### P2-E — Concept Merge kapanışı (2026-08-24)

Decision Packet 1 (Concept Merge) çözüldü — explicit kullanıcı kararı:
merge TEK atomik operasyondur, kısmi başarı YASAKTIR. Migration
GEREKMEDİ (0035 hâlâ TEK production migration'dır, 0036 açılmadı).

**Merge conflict-free path = COMPLETE.** `ConceptLifecycleService.merge`
tam implement edildi: kaybeden `deprecated` olur, kazanana `redirect`
yaratılır, DÖRT referans türü (fact_node.concept_id, block_concept.
concept_id, glossary_entry.concept_ref, learning_objective.concept_id —
GERÇEK şemadan yeniden doğrulandı, önceki P2-C envanteriyle BİREBİR
aynı) kazanana taşınır, TEK `merge` lifecycle event'i kaydedilir — hepsi
TEK bir `db.transaction()`de. `block_concept`in bileşik PK'si `(block_id,
concept_id)` mükerrer-referans dedup'ı gerektirir (bir Block hem
kaybedene hem kazanana ZATEN bağlıysa kaybedenin satırı silinir,
kazananınki bozulmaz); `fact_node`/`glossary_entry`/`learning_objective`
üzerinde böyle bir kısıt yok, basit UPDATE yeterli.

**`LearningObjectiveRepository` = YENİ, KASITLI MİNİMAL.** Sprint 0'ın 10
frozen repository'sinde YOKTU (P2-C'nin bloke nedenlerinden biri). Yalnızca
merge'in ihtiyaç duyduğu iki metotla eklendi: `findByConceptId` +
`repointConcept`. Bir Learning Objective ALT SİSTEMİ (CRUD/validation)
İCAT EDİLMEDİ.

**Contradicts çakışması = FAIL-CLOSED, çözüm primitive'i İCAT EDİLMEDİ.**
Content Spec §7.5'in "`contradicts` çakışması varsa önce Governance
çözer" cümlesi hâlâ operasyonel olarak TANIMSIZDIR (hangi varlıklar
arasında, "çözüm" DB'de nasıl işaretlenir — hiçbiri hiçbir frozen belgede
YOK). Bu belirsizlik ÇÖZÜLMEDİ, yalnızca DAR bir DB/domain-geçerli
çakışma somut olarak denetlenir: kaybeden/kazanan arasında DOĞRUDAN bir
`contradicts` kenarı (her iki yön) varsa merge `contradicts_conflict`
ile fail-closed olur — `DrizzlePageService.appendBlock`in M-03
denetimiyle BİREBİR aynı, zaten kanıtlanmış mekanizma (`edgeRepo.
outgoing`/`incoming` + SERIALIZABLE izolasyon + `withSerializationRetry`,
Final Audit Finding A). Aynı mekanizma "aynı kaybeden, farklı kazananlar"
eşzamanlılığını da korur — hiçbir yeni kilit/kuyruk/dağıtık mutex İCAT
EDİLMEDİ. Governance'ın bu çakışmayı GELECEKTE nasıl "çözdüğü" hâlâ
**GELECEK ALT SİSTEM** — bu P2-E'nin kapsamı DIŞINDA bırakıldı.

**Frozen imza değişikliği (bilinçli, gerekçeli):** `merge`in dönüş tipi
`Promise<void>`den `Promise<Result<void, MergeRejected>>`e değişti —
altı bağımsız ret nedenini (`not_found`, `same_concept`,
`invalid_lifecycle`, `stale_state`, `contradicts_conflict`,
`redirect_conflict`) tek bir `throw new Error(string)` ifade edemezdi
(programatik ayırt edilemezlik). Diğer beş concept lifecycle operasyonu
(rename/split/deprecate/redirect/alias) DEĞİŞMEDİ. `invalid_lifecycle`
yalnızca TERMİNAL durumu (`archived`, kanonik `isTerminalState`) reddeder
— `deprecate()`in kendi mevcut serbestliğini (herhangi bir durumdan
deprecate edilebilir) KISITLAMAZ.

**Merge Server Action authority boşluğu kapatıldı.** `concepts.ts`nin
`mergeConcepts`i artık `requireKeRole()` kullanır (`governance.ts`/
`review.ts`/`blocks.ts` ile AYNI ilke) — `actor` client'tan ASLA alınmaz.
`concepts.*`in DİĞER beş operasyonu (rename/split/deprecate/redirect/
createConcept/addConceptAlias) KASITLI OLARAK bu göçe dahil EDİLMEDİ —
bilinen, belgelenmiş, kapsam-dışı bir boşluktur (görev şartnamesi yalnızca
"merge Server Action'ı" için bu kapanışı istedi).

**Kanıt:** `tsc`/`eslint` temiz. Unit 550/550 (538 + 12 yeni — 10 saf
merge birim testi + 2 authz-contract vakası). Odaklı entegrasyon (3
dosya, gerçek TEST DB'ye karşı): 38/38 PASS; merge-özel dosya AYRICA 3
kez izole çalıştırıldı (eşzamanlılık testinin flake olmadığını
doğrulamak için) — hepsi PASS. Tam suite: entegrasyon 50 dosya/356 test
(351'den +5), 0 skip, 0 fail (2 ardışık koşu). `npm run build` PASS. TEST
projesi temizliği doğrulandı: `concept`/`concept_alias`/`concept_redirect`/
`concept_lifecycle_event`/`fact_node`/`block`/`block_concept`/
`glossary_entry`/`learning_objective`/`edge`/`auth.users`/`profiles` = 0,
canonical `validation_rule` = 91 (değişmedi). **Migration = NONE** —
şema değişikliği gerekmedi, 0035 hâlâ tek production migration. Production'a
bu görev boyunca SIFIR yazım (yalnızca TEST projesine karşı okuma/yazma).

**Durum:** P2-E = COMPLETE. `ConceptLifecycleService`in altı operasyonunun
(rename/alias/merge/split/deprecate/redirect) TAMAMI artık gerçek/atomik/
CAS-korumalıdır — P2-C'de başlayan concept lifecycle envanteri KAPANDI.

### P2-E.1 — Concept authority kapanışı + graph edge referans denetimi (2026-08-24)

Frontend'e geçmeden önce iki somut soru kapatıldı: `concepts.*`in merge
DIŞINDAKİ authz boşluğu ve graph edge'lerin merge semantiğine dahil olup
olmadığı.

**Bölüm A — Concept authority = KAPATILDI.** P2-E yalnızca `mergeConcepts`i
`requireKeRole()`e taşımıştı; kalan altı operasyon (createConcept,
addConceptAlias, renameConcept, splitConcept, deprecateConcept,
redirectConcept) hâlâ `requireAuthenticatedUser()` + ham client
`actor`/`actingAs` kullanıyordu — Blocks'un P2-D.1 öncesi durumuyla AYNI
sınıf boşluk (`ke_role`si OLMAYAN kimliği doğrulanmış bir kullanıcı bile
herhangi bir `actor`/`actingAs` iddia ederek concept mutasyonu
yapabilirdi). `ConceptService`/`ConceptLifecycleService` genelinde
`actingAs`/`actor`in HİÇBİR yerde yetki dallanması için kullanılmadığı
yeniden doğrulandı (grep, sıfır eşleşme) — rol-eskalasyonu değil,
rol-üyeliği sahteciliğiydi. **Kapatıldı:** `concepts.schema.ts` TAMAMEN
`*CoreSchema`/`*ActionSchema` iki-katman desenine taşındı (governance/
review/blocks/merge ile AYNI); `concepts.ts`nin YEDİ fonksiyonunun TAMAMI
artık `requireKeRole()` kullanır. `reason` KASITLI OLARAK client-facing
KALDI (kimlik alanı değil, governance-bağlam alanı — `grantException`in
`reason`ıyla aynı sınıflandırma).

**Bölüm B — Graph edge referans denetimi = SINIFLANDIRMA D (spec
belirsiz), merge kodu DEĞİŞTİRİLMEDİ.** Content Specification §6.1
yeniden okundu: Concept, Fact Node ve Block ile birlikte grafiğin ÜÇ
düğüm tipinden biridir — `edge.from_id`/`to_id` GERÇEKTEN bir Concept
ID'sine işaret EDEBİLİR (yalnızca kolon adından/FK yokluğundan
çıkarılmadı, spec'in kendi metninden doğrulandı). Ancak §7.5'in Merge
satırı ("kaybedene bağlı tüm referanslar kazanan ID'ye taşınır") graph
edge'lerini AÇIKÇA ne dahil eder ne hariç tutar — kelime, P2-E'nin zaten
taşıdığı dört "concept-as-ATTRIBUTE" tablosuyla (fact_node/block_concept/
glossary_entry/learning_objective) mi sınırlı, yoksa "concept-as-GRAPH-
NODE" ilişkilerini (edge'ler) de mi kapsıyor — hiçbir yerde netleşmiyor.
Üç olası kapanış test edildi:
- **(A) Repoint gerekli** — spec'te bunu AÇIKÇA söyleyen HİÇBİR cümle yok.
- **(C) Redirect çözümü repoint'i gereksiz kılar** — bu, `glossary_entry`
  için AÇIKÇA doğru ("Lifecycle/redirect are read from the Concept
  Registry at resolution time", Technical Architecture §2.3) — ama
  GERÇEK `DrizzleGraphService` kodu (`learningPath`/`prerequisitesOf`)
  incelendiğinde `edgeRepo.outgoing`/`incoming`i DOĞRUDAN, HİÇBİR
  redirect-çözümlemesi OLMADAN kullandığı doğrulandı — `ConceptRepository.
  resolveRedirect` GraphService'in hiçbir yerinde çağrılmıyor. Bu yüzden
  (C) KANITLANAMAZ — mevcut kod redirect'i graph traversal'da hiç
  ÇÖZMÜYOR.
- **(B) Edge kaybedende kalmalı** — `concept_alias`/`concept_lifecycle_
  event`in (P2-E'de bilerek repoint edilmeyen, "concept'in kendi kimlik
  geçmişi" tabloları) emsaliyle TUTARLI olurdu, ama edge'ler bunlardan
  NİTELİK olarak farklıdır: alias/event PASİF denetim izidir, edge'ler
  ise `learningPath()`/`prerequisitesOf()` tarafından AKTİF pedagojik
  sıralama için kullanılır — kaybedende "sıkışıp kalmaları" kazananın
  öğrenme yolu üretiminde o ilişkileri KAYBETMESİ anlamına gelebilir. Bu
  fonksiyonel sonuç FARKI, (B)yi basit bir emsal-eşleştirmesiyle
  ONAYLAMAK için yeterince ciddidir — spec bunu AÇIKÇA söylemiyor.

**Sonuç: SINIFLANDIRMA D.** Hiçbiri metinsel olarak kanıtlanamadı — yalnızca
(C) kod incelemesiyle KESİN OLARAK ELENDİ. Uydurma semantik YOK: merge
kodu DEĞİŞTİRİLMEDİ (edge repoint EKLENMEDİ), çünkü (A) kanıtlanmadan
bir repoint mekanizması eklemek daha invaziv/geri-alınması-zor bir
İCAT olurdu. **Kayıp ürün kararı** (gelecekte çözülmesi gerekir): "§7.5'in
'kaybedene bağlı tüm referanslar' ifadesi graph edge'lerini kapsıyor mu,
ve kapsamasa bile `GraphService`in traversal'ı `concept_redirect`i
çözmesi mi gerekiyor (edge'ler kaybedende kalsa bile)?" contradicts
denetimi (`edgeRepo.outgoing`/`incoming` + SERIALIZABLE) bu belirsizlikten
ETKİLENMEDİ — DEĞİŞTİRİLMEDİ, hâlâ aynı doğru/kanıtlı mekanizma.

**Kanıt:** `tsc`/`eslint` temiz. Unit 558/558 (550 + 8 yeni — 6 yeni
concepts `*ActionSchema` şema-şekli döngüsü + 2 açık sahte-payload
testi). Odaklı entegrasyon (4 dosya, gerçek TEST DB'ye karşı): 45/45
PASS — `authz.integration.test.ts`e eklenen (H) testi dahil (DB-çözümlü
rolün `concepts.core.ts` üzerinden `actingAs`/`actor` olarak doğru
aktığını kanıtlar, `requireKeRole()`ün fail-closed davranışını TEKRAR
kanıtlamaz). Tam suite: entegrasyon 50 dosya/357 test (356'dan +1), 0
skip, 0 fail (2 ardışık koşu). `npm run build` PASS. TEST projesi
temizliği doğrulandı: `concept`/`concept_alias`/`concept_redirect`/
`concept_lifecycle_event`/`edge`/`block`/`auth.users`/`profiles` = 0,
canonical `validation_rule` = 91 (değişmedi). **Migration = NONE.**
Production'a bu görev boyunca SIFIR yazım.

**Durum (o gün itibarıyla):** P2-E.1 = COMPLETE. `concepts.*`in TÜM
mutasyon yüzeyi artık `requireKeRole()` ile korunur. O gün için hâlâ AÇIK
kalan iki nokta — `GovernanceService.transferOwnership`in IMPLEMENTATION
BLOCKED durumu ve graph edge/merge kararı — HER İKİSİ DE aynı gün İÇİNDE
kapatıldı: **P2-E.2** (Decision Packet 3, Option A — kaybedenin edge'leri
kazanana repoint edilir, self-edge/duplicate fail-closed) graph edge
sorusunu çözdü; **P2-F** (+ P2-F.1 RLS sertleştirmesi, + P2-F.2 production
apply) `transferOwnership`i CAS-korumalı, kalıcı `governance_event`
audit'iyle implement etti (Production migration 0036/0037 uygulandı).
Ayrıntı için bkz. commit `e4a5032`/`64cfd25`/`0021ea1`/`360bfc0`.

---

## Red Team Bulgu Durumu — TEK OTORİTER TABLO

Wave 2 kapanışı itibarıyla geçerli durum. **Bu tablo tek doğruluk
kaynağıdır** — belgenin başka hiçbir yerinde çelişen bir durum ifadesi
bulunmamalıdır. Kod tarafında bloklayıcı YOKTUR.

| Bulgu | Durum | Not |
|---|---|---|
| C-01 | **CLOSED** (2026-08-21) | Yedek kapsamı düzeltildi (kod); GitHub'daki 45 geçmiş koşunun tamamı `pg_dump` çalışmadan fail olduğundan eski-format artifact hiç ÜRETİLMEMİŞ (silinecek yok); workflow manuel DISABLED. Bkz. "C-01 kök kapanışı" |
| C-02 | **CLOSED** | `public`, Data API Exposed Schemas'tan kaldırıldı (2026-08-19) + 0032 kolon-kapsamlı grant savunması. Doğrulandı: `/rest/v1/<public-tablo>` → HTTP 404 `PGRST205`. **Gelecek özellik kapısı SATISFIED** |
| C-03 | **CLOSED** | Upload öncesi sahiplik + UUID doğrulaması (AUTHZ-01) |
| C-04 | **CLOSED** | Import sınırları + açık sahiplik predikatları (BOUND-01, AUTHZ-03) |
| C-05 | **CODE CLOSED** + control-plane | Parola politikası/re-auth/session revocation (AUTH-04); leaked-password Pro plan gerektiriyor (aşağıda) |
| C-06 | **DEFERRED** | `getClaims()` yerel doğrulaması + JWT expiry — AUTH-03'te belgelenmiş kabul edilmiş tradeoff |
| C-07 | **CLOSED** (2026-08-21) | İzole TEST projesi (`kpss-os-test`) + merkezi fail-closed guard (TEST-01/02/03) + reprezentatif VE tam entegrasyon suite'i orada PASS. Kanıt aşağıda "C-07 kök kapanışı" |
| C-08 | **CLOSED** | `toSafeError`/`DomainError`; 27 çağrı yeri migrate edildi (ERR-01) |
| C-09 | **CLOSED** | Sabit-zamanlı cron kimlik karşılaştırması + gözlemlenebilirlik (CRON-01) |
| C-10 | **CLOSED** | Sahip-kapsamlı okumalar (AUTHZ-03) |
| C-11 | **PARTIAL** | Temel header'lar CLOSED; **tam CSP PRE-LAUNCH** (aşağıda) |
| C-12 | **CLOSED** | INVOKER fonksiyon `search_path` sertleştirmesi, migration 0033 (FN-01) |
| C-13 | **CLOSED** | Girdi üst sınırları (BOUND-01) |
| C-14 | **CLOSED** | Sınırlı, asla kısmi olmayan export (EXPORT-01) |
| C-15 | **PRE-LAUNCH** | `/auth/confirm`, login, signup için kötüye kullanım/rate-limit koruması |
| C-16 | **CLOSED** (2026-08-21) | Role-identity binding (AUTHZ-02) `profiles.ke_role` + `requireKeRole()` ile kuruldu; governance/review artık client-supplied kimlik kabul etmiyor. KE page-wiring AYRI, gelecekteki bir sprint. Kanıt yukarıda "C-16" |

### Control-plane (kod ile kapatılamaz)

| Madde | Durum | Konum / Not |
|---|---|---|
| **C-02 — Data API exposed schema** | **TAMAMLANDI (2026-08-19)** | Dashboard → Project Settings → API → "Exposed schemas": `public` KALDIRILDI. Exposed schemas artık yalnızca `graphql_public` (bilinçli olarak korunuyor). Doğrulama sonuçları aşağıdaki bölümde. |
| **C-05 — Leaked password protection** | MANUAL REQUIRED — **plan ile bloklu** | Dashboard → **Authentication → Providers → Email** (`/dashboard/project/_/auth/providers?provider=Email`) → "Prevent the use of leaked passwords". **Supabase dokümantasyonu bu özelliğin Pro Plan ve üzeri gerektirdiğini belirtiyor; bu projenin organizasyonu şu an `free` planda** (canlıda doğrulandı) — yani basit bir toggle değil, önce plan yükseltmesi gerekir. Kod tarafı politika (AUTH-04) bundan BAĞIMSIZ olarak zaten uygulanmış durumdadır. |

**İlgili opsiyonel sertleştirme (bu turda YAPILMADI, gerekli değil):** aynı
Email provider sayfasında **"Require current password when changing
password"** ayarı var — etkinleştirilirse Supabase, `updateUser`
çağrılarında `current_password` doğrulamasını PROVIDER seviyesinde zorlar.
Uygulama katmanı bunu zaten `signInWithPassword` re-auth'u ile yapıyor
(AUTH-04); bu ayar yalnızca ek bir savunma katmanı olur. Etkinleştirilirse
`changePassword`'ün mevcut akışının hâlâ çalıştığı doğrulanmalıdır.

### C-01 kök kapanışı — doğrulama sonuçları (2026-08-21)

C-01, GitHub'daki `nightly-backup.yml` workflow'unun `auth`/`storage`
şemalarını da içeren GENİŞ (`--schema=public` olmadan) `pg_dump`
artifact'ları üretme riskiyle ilgiliydi. Kod düzeltmesi (`--schema=public`
+ CI assertion adımı, bkz. SEC-02) yerel repoda Wave 1'de (`a7b10a1`)
yapılmıştı, ancak bu commit GitHub'a UZUN SÜRE hiç PUSH edilmemişti —
GitHub `origin/main` `037d921` referansında donmuş kalmıştı (kod-düzeltmesi
ile GitHub'daki gerçek durum arasında bir sapma vardı, bu turda fark
edildi ve düzeltildi).

**Doğrulanan gerçekler:**

| Kontrol | Sonuç |
|---|---|
| GitHub'daki 45 geçmiş workflow koşusunun (run #1 – #45, Jul 7 – Aug 21) TAMAMI | **FAIL** — hepsi kırmızı |
| Başarısızlık nedeni (3 örnek: en eski/#1, ortadaki/#30, en yeni/#45 tek tek incelendi) | `postgres:17-bookworm` konteynerinin varsayılan shell'i `set -o pipefail`'i desteklemiyor (`Illegal option -o pipefail`) — script `pg_dump` çalışmadan, İLK SATIRDA patlıyor |
| Bu, `--schema=public` fix'inin doğruluğuyla ilgili mi? | **HAYIR** — tamamen ilgisiz, önceden var olan bir CI/ortam uyumsuzluğu. Fix'in kendisi hiçbir zaman GERÇEKTEN test edilememiş (job pg_dump'a hiç ulaşmadı) |
| Her üç örnek run'da "Artifacts" | **— (sıfır)** — hiçbir run, eski (şema-kapsamsız) formatta DAHİ, hiçbir `kpss-os-backup-*.sql.gz` artifact'ı üretmemiş |
| Silinmesi gereken eski/geniş-kapsamlı DB backup artifact'ı | **0** |
| Fotoğraf artifact'ları (`kpss-os-photos-*`) | Ayrı, incelenmedi/dokunulmadı — C-01 kapsamı DEĞİL |
| Workflow durumu | Claude in Chrome ile GitHub UI'den manuel **DISABLED** (`Actions → Nightly backup + ping → ... → Disable workflow`) — zamanlanmış tetikleme artık çalışamaz |
| Artifact içeriği indirildi/incelendi mi? | **HAYIR** — yalnızca run/job durumu ve step log'ları (secret içermeyen) incelendi |

**Önemli ayrım:** GitHub'ın yedekleme sistemi bu bulgunun kapanışına kadar
**İŞLEVSEL DEĞİLDİ** (yukarıdaki shell hatası nedeniyle) — bu bir
backup/recovery GÜVENİLİRLİK sorunudur, C-01'in konusu olan bir VERİ
SIZINTISI sorunu DEĞİLDİR. Workflow şu an bilinçli olarak DISABLED
bırakılmıştır (bkz. BACKUP-R1 aşağıda) — proje şu an local-only çalışıyor
ve GitHub yedeği yeniden etkinleştirilmeden/onarılmadan önce ayrı, şifreli
bir offline yedekleme stratejisi tasarlanacaktır (pre-launch).

**C-01 = CLOSED.** SEC-02 invariant'ı (yedeklerin auth/storage taşımaması
gerektiği kuralı) kalıcı olarak geçerliliğini korur — gelecekte yedekleme
yeniden etkinleştirildiğinde/onarıldığında bu kural yeniden doğrulanmalıdır.

### C-02 kök kapanışı — doğrulama sonuçları (2026-08-19)

Dashboard değişikliği sonrası, iki disposable kullanıcıyla (owner'a hiçbir
yazma yapılmadan) canlıda doğrulandı:

| Kontrol | Sonuç |
|---|---|
| `/rest/v1/settings\|tasks\|wrong_answers` — **anon** bağlam | **KAPALI** — HTTP 404, `PGRST205` (tablo Data API şema önbelleğinde yok), sıfır satır |
| Aynı tablolar — **authenticated** (disposable JWT) bağlam | **KAPALI** — aynı 404/`PGRST205`, sıfır satır |
| Supabase Auth (`signInWithPassword` + `getUser`) | **PASS** — aynı kullanıcı çözülüyor |
| Supabase Storage (yetkili upload + signed URL okuma) | **PASS** — HTTP 200 |
| Storage sahiplik politikası (B → A'nın klasörü) | **PASS** — reddedildi |
| Drizzle/`withRlsDb`: provisioning, settings read/update, task read/update, study session create/delete, wrong answer create/read, `user_topic_progress` read | **PASS** — tamamı çalışıyor |
| RLS izolasyonu (B, A'nın settings'ini okuyamaz / wrong_answer'ını güncelleyemez) | **PASS** — 0 satır, veri değişmedi |
| Owner fingerprint / orphan / disposable temizliği | **PASS** — fingerprint birebir aynı, 15 tabloda orphan=0, artık kullanıcı/nesne yok |

**`graphql_public` bilinçli olarak expose kalır** — uygulama verisi
içermez; kaldırılması C-02 ile ilgisizdir.

Kanıtlanan mimari sonuç: uygulama veri yolu tamamen sunucu tarafı
Drizzle/`withRlsDb` üzerindedir ve PostgREST'e hiç bağımlı değildir —
`public` şemasının Data API'den kaldırılması hiçbir uygulama yolunu
kırmadı.

### C-07 kök kapanışı — doğrulama sonuçları (2026-08-21)

Kullanıcı, TEST projesinin (`kpss-os-test`, ref `phdjqdsylbouexulzbjj`)
Dashboard'ından anon/service-role/DB bağlantı bilgilerini alıp
`.env.test.local`'a (yerel, untracked) yazdı — bu değerler hiçbir zaman
sohbete/commit'e/loglara yazılmadı. Bir DB parola encoding hatası (Dashboard
placeholder'ındaki köşeli parantezlerin literal bırakılması) ve ardından bir
pooler senkronizasyon gecikmesi, Claude in Chrome ile TEST projesinin
(yalnızca TEST — production'a hiç dokunulmadan, proje kimliği ekran +
sayfa başlığıyla doğrulandıktan sonra) veritabanı parolası sıfırlanarak ve
yalnızca URL-unreserved karakter seti (`A-Za-z0-9-_.~`) kullanılarak
giderildi. Sonuç:

| Kontrol | Sonuç |
|---|---|
| Guard (`npm run test:integration:check-env`) | **PASS** — çözülen ref `phdjqdsylbouexulzbjj` |
| TEST DB bağlantısı (pooler + direct, ikisi de) | **PASS** — subjects=6, topics=104 |
| Reprezentatif suite (RLS izolasyonu, import ownership, wrong-answer photo/Storage, hesap silme, provisioning, settings, parola/Auth, cron/refresh — 9 dosya) | **PASS** — 63/63 test, 0 skip (5 ardışık koşuda tutarlı) |
| **Kök neden bulunan/düzeltilen gerçek test-ortamı sorunu:** `tryConnect()`'in 5sn `connect_timeout`'u, izole projenin Nano/free-tier pooler'ına karşı ampirik olarak flaky zaman aşımına uğruyordu (testler "DATABASE_URL erişilemez" diyerek SESSİZCE skip ediliyordu — üretim/test mantığında hata yoktu). 20sn'ye çıkarıldı (`test-db.ts`), 5/5 ardışık tam-suite koşusunda hiç skip kalmadı. | **DÜZELTİLDİ** |
| Tam entegrasyon suite'i (`npm run test:integration`) | **PASS** — 48/48 dosya, 306/306 test, 0 skip, 0 fail |
| Production guard kanıtı (`test-env-guard.test.ts`, saf/birim, Supabase'e dokunmadan) | **PASS** — 10/10, PRODUCTION ref (`kqovzwfxnwrjhzqddpoc`) işaretten bağımsız reddediliyor |
| TEST projesi temizlik doğrulaması | **PASS** — auth.users=0, storage.objects=0, settings/program_days/tasks/wrong_answers/sr_items=0, orphan=0, global katalog değişmedi (subjects=6, topics=104) |
| PRODUCTION READ-ONLY son kontrol | **PASS** — subjects=6, topics=104, orphan=0, owner satırları (settings=1, program_days=82, tasks=586) oturum başındaki fingerprint'le birebir aynı, auth.users=1 (yalnızca gerçek owner) |
| Production yazma | **ZERO** — bu turda production'a hiçbir INSERT/UPDATE/DELETE/Auth-create/Storage-write yapılmadı |

**C-07 = CLOSED.** Kalıcı kural: TEST-01/TEST-02/TEST-03 (yukarıda) belgede
kalır — bu, tek seferlik bir düzeltme değil, kalıcı bir test-mimarisi
gereksinimidir.

### ÖZELLİK KAPISI — C-02 kök kapanışı ✅ SATISFIED

**Kapı durumu: AÇIK.** Aşağıdaki koşul 2026-08-19'da karşılandı; bu bölüm
KALDIRILMAZ — kural kalıcıdır ve gelecekteki her yeni tablo için geçerlidir.

**Kalıcı kural:** Kullanıcı tarafından yazılabilir yeni tablolar
**sunucu-otoriter** kalmalı ve **Data API üzerinden yanlışlıkla doğrudan
yazılabilir hale GELMEMELİDİR** — özellikle:

- oyun / oyun oturumu tabloları
- XP / ödül / gamification tabloları
- leaderboard tabloları
- sosyal tablolar (post, comment, like, follow)
- AI-memory / AI-conversation tabloları
- notification tabloları

**Gerekçe (kapı neden vardı):** Bu özelliklerin tamamı **sunucu-otoriter**
olmak zorundadır (GAME-01, SOCIAL-01, PAY-01). `public` Data API üzerinden
expose iken, eklenen her yeni tablo Supabase'in proje-seviyesi
default-privilege kurulumu nedeniyle otomatik olarak `anon`/`authenticated`
CRUD grant'ı miras alıyor ve `/rest/v1/<tablo>` üzerinden **doğrudan
yazılabilir** hale geliyordu. Bu durumda "skoru sunucu hesaplar" gibi her
invariant, uygulama katmanı hiç çalıştırılmadan atlanabilirdi — özellik
daha doğduğu anda kırılmış olurdu.

**Bugün geçerli olan devam eden yükümlülük:** `public` artık expose
DEĞİL, dolayısıyla yeni bir tablo eklemek tek başına onu Data API'den
yazılabilir yapmaz. Ancak bu koruma bir **konfigürasyona** bağlıdır, koda
değil. Bu nedenle:

1. Exposed Schemas'a `public` (veya uygulama verisi taşıyan başka bir
   şema) **geri eklenmemelidir**. Eklenmesi gerekirse, o şemadaki her
   tablonun RLS + grant duruşu yeniden denetlenmelidir.
2. Yeni yazılabilir tablolar, Data API kapalı olsa BİLE kendi RLS
   politikalarını ve sunucu-otoriter yazma yolunu taşımalıdır — Data API
   kapalılığı tek savunma olarak KULLANILMAZ (AUTHZ-03 / RLS-03).
3. Bu bölüm, kapı karşılandıktan sonra da belgede KALIR: gelecekteki bir
   agent/geliştirici için "bu kural neden var" kaydıdır.

### Pre-launch

#### Tam Content-Security-Policy (C-11 kalanı)

Wave 2 temel header'ları ekledi (`X-Content-Type-Options`,
`Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options` ve
`Content-Security-Policy: frame-ancestors 'none'` — bu sonuncusu eksiksiz
ve enforced bir clickjacking politikasıdır, "kısmi" değil).

**Bilinçli olarak ERTELENEN:** `script-src`/`style-src`/`connect-src`
içeren tam CSP. Gerekçe ölçüldü: Next.js App Router nonce altyapısı
olmadan inline bootstrap script'i yayar (`'unsafe-inline'` gerektirir —
politikanın XSS değerini yok eder) ve `maplibre-gl` blob Worker + WASM
kullanır. Gerçek dış origin envanteri: Supabase (Auth/Storage),
`api.maptiler.com`, `tiles.openfreemap.org`. (Google Fonts DEĞİL —
`next/font/google` fontları build'de indirip kendi origin'imizden servis
eder.) Tam CSP nonce/hash altyapısı + sabit production domain gerektirir;
"çalışsın diye" `'unsafe-inline'` eklemek güvenlik tiyatrosu olurdu.

#### C-15 — public-auth kötüye kullanım koruması

`/auth/confirm`, login ve signup için rate-limit/abuse koruması. Public
signup açılmadan önce gereklidir. Bugün yalnızca Supabase provider
limitlerine dayanılıyor.

#### BACKUP-R1 — GitHub yedekleme güvenilirliği (backup/recovery, C-01'den AYRI)

**Bu bir veri sızıntısı bulgusu DEĞİLDİR** (C-01 = CLOSED, bkz. yukarıdaki
kök kapanışı) — bu bir **güvenilirlik/recovery** backlog maddesidir.

GitHub'daki `nightly-backup.yml` workflow'u şu an bilinçli olarak
**DISABLED**: (1) proje şu an local-only çalışıyor, uzak repoya kod
push'u istenmiyor; (2) workflow'un kendisi zaten İŞLEVSEL DEĞİLDİ — 45
geçmiş koşunun tamamı `set -o pipefail` shell uyumsuzluğu nedeniyle
`pg_dump` çalışmadan fail oluyordu (bkz. C-01 kök kapanışı). Bu shell
hatası bu turda BİLİNÇLİ OLARAK ONARILMADI.

**Pre-launch'tan önce gereken:** GitHub Actions'a bağımlı olmayan,
şifreli bir local/offline yedekleme stratejisi tasarlanmalı. GitHub
yedeklemesi yeniden etkinleştirilecekse, önce shell uyumsuzluğu
düzeltilmeli VE en az bir koşunun gerçekten `pg_dump`'a ulaşıp
`--schema=public` assertion'ından (SEC-02) geçtiği canlı olarak
doğrulanmalıdır — bugüne kadar bu hiç doğrulanamadı.

---

## Değişiklik Günlüğü

- **2026-08-18** — İlk sürüm. Comprehensive Red Team (Wave 0, salt-okunur
  denetim) + Wave 1 Remediation (C-01/C-02/C-03/C-05 kod-tarafı düzeltmeleri
  + bu belge) sonrası oluşturuldu.
- **2026-08-18 (Wave 1 kapanışı)** — MIG-01 (migration immutability) süreç
  invariant'ı ve süreç olayı kaydı eklendi. Backlog bölümü eklendi (belgenin
  geri kalanı zaten ona atıf yapıyordu). C-03'ün orphan-compensation
  davranışı, veri kaybı regresyonu nedeniyle kaldırıldı — ilgili gerekçe
  `actions/wrong-answer-photo.ts` dosya-üstü yorumunda.
- **2026-08-19 (C-02 kök kapanışı)** — Supabase Data API "Exposed schemas"
  listesinden `public` kaldırıldı (`graphql_public` bilinçli olarak kaldı).
  Canlı doğrulama: public uygulama tablolarına doğrudan PostgREST erişimi
  HTTP 404 `PGRST205`; Auth, Storage, Drizzle/`withRlsDb` ve RLS izolasyonu
  PASS; owner fingerprint değişmedi, orphan=0, disposable artık yok.
  **C-02 = CLOSED**, gelecek özellik kapısı **SATISFIED** (kural kalıcı
  yükümlülük olarak belgede kalır).
- **2026-08-19 (Wave 2)** — Çekirdek uygulama sertleştirmesi. Yeni
  invariant'lar: **BOUND-01** (girdi/koleksiyon sınırları), **ERR-01**
  (altyapı hatası maskeleme), **CRON-01** (sabit-zamanlı cron kimlik
  doğrulaması + gözlemlenebilirlik), **EXPORT-01** (sınırlı, asla kısmi
  olmayan export). **AUTHZ-03** ve **FN-01** genişletildi (import'ta açık
  sahiplik predikatları; SECURITY INVOKER fonksiyonlarda `search_path`
  sertleştirmesi, migration 0033). Kapatılan Red Team bulguları: C-04,
  C-08, C-09, C-10, C-12, C-13, C-14; C-11 temel header'larla kısmi
  (tam CSP pre-launch'a ertelendi, gerekçesi yukarıda).
- **2026-08-20 (C-07 — izole test ortamı, PARTIAL)** — Yeni **TEST-01/02/03**
  invariant'ları eklendi. Ayrı Supabase projesi (`kpss-os-test`,
  `phdjqdsylbouexulzbjj`, $0/ay) oluşturuldu; tüm migration'lar + global
  katalog seed edildi; merkezi fail-closed guard (`src/db/__tests__/
  test-env.ts`) inşa edildi ve gerçek Vitest koşusunda kanıtlandı
  (48/48 entegrasyon dosyası guard'sız durumda 0-test FAIL). `test:unit`/
  `test:integration`/`test:integration:check-env` script'leri eklendi;
  birim suite (505/505) artık Supabase'e hiç dokunmuyor. **C-07 = PARTIAL**
  (CLOSED değil): reprezentatif entegrasyon testleri izole projeye karşı
  henüz koşulmadı — hiçbir MCP aracı yeni projenin service-role/DB
  şifresini döndürmüyor (araç kısıtı, aşağıda "Control-plane" değil ama
  benzer nitelikte bir manuel-adım gereksinimi).
- **2026-08-21 (C-07 kök kapanışı)** — Kullanıcı, TEST projesinin
  Dashboard'ından anon/service-role/DB bağlantı bilgilerini alıp
  `.env.test.local`'a yazdı (değerler hiçbir zaman sohbete/commit'e
  yazılmadı). Bir DB parola encoding hatası + pooler senkronizasyon
  gecikmesi Claude in Chrome ile TEST projesinin (yalnızca TEST) parolası
  sıfırlanarak giderildi. Reprezentatif suite (9 dosya/63 test) ve tam
  entegrasyon suite'i (48 dosya/306 test) izole TEST projesine karşı 0
  skip/0 fail ile PASS. Yol boyunca gerçek bir test-ortamı sorunu bulundu
  ve düzeltildi: `tryConnect()`'in 5sn `connect_timeout`'u izole projenin
  Nano-tier pooler'ına karşı flaky zaman aşımına uğruyordu (testler
  sessizce skip ediliyordu) — 20sn'ye çıkarıldı, 5/5 ardışık koşuda
  doğrulandı. TEST projesi temizlik doğrulaması PASS (auth.users=0,
  storage.objects=0, tüm fixture tabloları=0, orphan=0, katalog
  değişmedi). PRODUCTION READ-ONLY son kontrol PASS (fingerprint birebir
  aynı, production'a bu turda ZERO yazma). `docs/testing/
  INTEGRATION_TEST_ENV.md` eklendi (değişken ADLARI, değer yok).
  **C-07 = CLOSED.**
- **2026-08-21 (C-01 kök kapanışı + local-only git freeze)** — Git
  forensics: local `main` (`ab8e8df`) origin/main'in (`037d921`) 45 commit
  ileride, fast-forward, divergence yok — bir önceki turda push edildi
  (kullanıcı SONRADAN local-only tercih etti; bu push GERİ ALINMADI,
  yalnızca ileri push'lar durduruldu). GitHub'daki 45 `nightly-backup.yml`
  koşusunun TAMAMI, `set -o pipefail` shell uyumsuzluğu nedeniyle
  `pg_dump` hiç çalışmadan fail etmiş — eski (şema-kapsamsız) formatta
  DAHİ hiçbir `kpss-os-backup-*.sql.gz` artifact'ı hiç üretilmemiş (3
  örnek run — en eski/orta/en yeni — Claude in Chrome ile tek tek
  doğrulandı). Silinecek eski artifact YOK. Workflow GitHub UI'den manuel
  DISABLED edildi. Yeni **BACKUP-R1** backlog maddesi eklendi (yedekleme
  güvenilirliği, C-01'den ayrı). `origin` remote'u yereldeki repodan
  kaldırıldı (`git remote remove origin`) — local git geçmişi, GitHub
  repository'si ve mevcut GitHub commit'leri DOKUNULMADI, yalnızca bu
  makinedeki push YETENEĞİ kaldırıldı. **C-01 = CLOSED.**
- **2026-08-21 (P2-A — Role & Identity Foundation, AUTHZ-02 / C-16
  kapanışı)** — `profiles.ke_role` (migration 0034, nullable enum,
  varsayılan NULL) + sunucu-türetilmiş `requireKeRole()`/
  `resolveKeRoleForUser()` primitive'i (`withRlsDb`, `select_own` RLS).
  `governance.ts`/`review.ts`teki TÜM export edilen fonksiyonlar artık
  client-supplied `actingAs`/`proposedBy`/`approverId`/`reviewerId`/
  `actorId` KABUL ETMİYOR — Zod şemasından tamamen kaldırıldı
  (`*ActionSchema`, `governance.schema.ts`/`review.schema.ts`).
  `transferOwnership`'in `fromOwnerId`/`toOwnerId`'si ve
  `openSourceDefectEscalation`'ın `escalatedTo`'su (sıradan varlık/routing
  referansı, kimlik DEĞİL) bilinçli olarak client input kaldı. Yol boyunca
  gerçek bir C-07 test-ortamı hatası bulunup düzeltildi:
  `applyTestEnvironment()`in kendi `NEXT_PUBLIC_SUPABASE_URL` alias'ı,
  sonraki `resolveTestEnvironment()` çağrılarında kendi kendine "production
  ile çakışıyor" yanlış pozitifi üretiyordu (production-ref anlık görüntüsü
  artık process başına bir kez, mutasyondan önce önbelleğe alınıyor; saf
  `resolveTestEnvironmentFromEnv` DEĞİŞMEDİ, yeni regresyon testi eklendi).
  Kanıt: birim (`authz-contract.test.ts`, 12 test) + izole TEST projesine
  karşı entegrasyon (`authz.integration.test.ts`, 5 test, 0 skip) + tam
  suite (49 dosya/311 test, 0 skip/0 fail) + build PASS. Migration 0034
  önce TEST'e sonra PRODUCTION'a (yalnızca şema, veri mutasyonu yok)
  uygulandı; owner'a ayrı, tek seferlik, kapsamlı bir `UPDATE` ile
  (migration'a gömülü DEĞİL, uygulama kodunda `if userId === ...` YOK)
  `governance_board` rolü atandı — owner'ın diğer tüm verisi (fingerprint)
  değişmedi. **AUTHZ-02 gerçek uygulamayla güncellendi, C-16 = CLOSED**
  (KE page-wiring kapsam DIŞI, ayrı bir gelecek sprint).
