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
Bugün tek-rol modeli (authenticated/anon) yeterlidir. Gelecekte
`moderator`/`admin` gibi roller eklendiğinde: rol bir DB kolonunda/tablosunda
yaşar, kullanıcının kendisi tarafından yazılamaz (kolon-seviyeli grant/RLS
policy ile korunur), ve JWT'ye gömülmez (JWT client tarafından decode
edilebilir/manipüle edilemez olsa bile, roller "sunucu her istekte DB'den
okur" ilkesine tabidir — bkz. GAME-01/SOCIAL-01'in aynı ilkesi).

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
**Kök neden (Red Team C-02, henüz MANUAL REQUIRED — bkz. Backlog):**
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
kullanılır. Kapanış: Dashboard → Settings → API → Exposed schemas →
`public`'i kaldır (MANUAL REQUIRED, bkz. Backlog).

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

**Açık madde:** bu değişiklikten ÖNCEKİ eski backup artifact'ları (30 gün
retention) hâlâ auth materyali taşıyor olabilir — bkz. Backlog "C-01
Existing Artifacts".

### SEC-03 — NEXT_PUBLIC_ yalnızca gerçekten public değerler için
`lib/env.ts`teki Zod şeması tek doğruluk kaynağıdır. `NEXT_PUBLIC_`
prefix'i yalnızca Supabase anon key ve MapTiler public key gibi TASARIM
GEREĞİ client'a giden değerler için kullanılır.

---

## Girdi ve Kaynak

### IN-01 — Her client girdisi şema ile doğrulanır VE üst sınırlıdır
Zod `.safeParse()` yalnızca ŞEKLİ değil, ÜST SINIRI da doğrulamalıdır
(dizi uzunluğu, string uzunluğu). "Şema var ama `.max()` yok" IN-01 ihlalidir.

**Bilinen açık madde (Wave 1'de DOKUNULMADI):** `data-import.ts`'in
`importSchema`sı dizi başına `.max()` taşımıyor — bkz. Backlog (Red Team
C-04, bu turun kapsamı dışında bırakıldı).

### IN-02 — Hiçbir kullanıcı-tetikli iş O(all users)/O(all rows) değildir
Nightly cron'un fair/bounded scheduler'ı (migration 0030,
`getPendingWorkItems`/`getRefreshCandidates`) bu ilkenin canlı örneğidir:
sabit `TOTAL_BATCH_LIMIT`/`REFRESH_BATCH_LIMIT`, fairness rotasyonu, soft
deadline. Yeni bir toplu-işlem endpoint'i eklenirken AYNI desen (bounded +
fair + idempotent) tekrarlanmalıdır — sınırsız `SELECT * FROM <tüm
kullanıcılar>` yasaktır.

---

## Çıktı

### OUT-01 — Ham DB/provider hata metni client'a dönmez
Constraint adları, SQL sözdizimi hataları, Supabase/Postgres iç mesajları
kullanıcıya asla gösterilmez — sabit, güvenli bir mesaja eşlenir.

**Bilinen açık madde (Wave 1'de kapsamlı DOKUNULMADI — Red Team C-08):**
`src/actions/*.ts`teki çoğu action hâlâ `err instanceof Error ?
err.message : ...` deseniyle ham hatayı döndürüyor. Wave 1 yalnızca
DOKUNULAN dosyalarda (settings.ts `changePassword`) bu deseni YENİ
eklemedi (`safeChangePasswordErrorMessage` ile sabit mesajlara eşlendi) —
repo-wide temizlik AYRI bir tur gerektirir.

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

## C-16 — Knowledge Engine Guardrail (bugün ulaşılamaz, gelecekte kilit gerektirir)

`src/actions/knowledge-engine/governance.ts`/`review.ts` `actingAs` rolünü,
`actorId`/`approverId`/`proposedBy` UUID'lerini **client'tan** alıyor ve
yalnızca "oturum var mı" kontrol ediyor (`requireAuthenticatedUser`) — HANGİ
rolü taşıdığını doğrulamıyor (B-1, "role-to-identity binding", belgelenmiş
IMPLEMENTATION BLOCKED). Bugün bu modüller build grafiğinde HİÇBİR sayfadan
import edilmediği için Next.js Server Action ID üretmiyor — RPC olarak
çağrılamıyorlar (doğrulandı: `.next/server/server-reference-manifest.json`
26 kayıtlı action içeriyor, hiçbiri KE değil).

**Zorunlu kural:** KE governance/review action'ları, `actingAs`/`actorId`/
`approverId`/`proposedBy` gibi alanların client'tan gelen değerinin
YETKİLENDİRME ANLAMI TAŞIMADIĞI bir role-identity binding modeli (AUTHZ-02)
kurulmadan HİÇBİR route/page'e bağlanmamalıdır. Bu turda KE'ye dokunulmadı
— yalnızca bu guardrail kayda geçirildi.

---

## Değişiklik Günlüğü

- **2026-08-18** — İlk sürüm. Comprehensive Red Team (Wave 0, salt-okunur
  denetim) + Wave 1 Remediation (C-01/C-02/C-03/C-05 kod-tarafı düzeltmeleri
  + bu belge) sonrası oluşturuldu.
