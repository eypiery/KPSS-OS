# KPSS OS — Implementation Plan v1.0

> **Kapsam notu (16 Ağustos 2026):** Bu plan, `KPSS_OS_Architecture_Final_v1.0.md`'nin tek-kullanıcı MVP fazı için yazıldı ve o faz için hâlâ doğru bir **tarihsel yürütme kaydı**dır (S0–S5 büyük ölçüde uygulandı — bkz. git geçmişi). Ürünün genel kapsamı artık [`KPSS_OS_Architecture_v2.0.md`](../architecture/KPSS_OS_Architecture_v2.0.md) tarafından tanımlanıyor; yeni sprint/roadmap planlaması bu dokümanın S0–S5 iskeletini değil, v2.0 Bölüm 5/17'deki Faz 1–3 planını temel almalıdır.

| Alan | Bilgi |
|---|---|
| **Kaynak** | `KPSS_OS_Architecture_Final_v1_0.md` (Architecture Final v1.0, RT2 uygulanmış) |
| **Belge tipi** | Uygulama sırası planı — mimari **değiştirilmez**, özellik **eklenmez/çıkarılmaz** |
| **Sprint iskeleti** | Mimarinin Bölüm 25'indeki S0–S5 takvimi birebir korunmuştur |
| **Amaç** | 15 Temmuz sabahı çekirdek döngü canlı; sonraki fazlarda ölçüm ve zekâ katmanları |
| **Tarih** | 5 Temmuz 2026 |

---

## 0. Planın Okunma Kuralları

Bu plan bir **geliştirme sırası** belgesidir; yeni bir tasarım kararı içermez. Aşağıdaki ilkeler tüm sprint'lere uygulanır:

1. **Sprint sınırları mimariden gelir.** S0–S5 ve tarihleri Bölüm 25'ten alınmıştır; MoSCoW önceliklendirmesi Bölüm 24'tendir. Bu plan yalnızca her sprint'in *içeriğini* ayrıntılandırır.
2. **API katmanı yoktur (cron hariç).** Mimari (Bölüm 18/33) gereği: **okumalar RSC**, **yazmalar Server Action**, tek gerçek API rotası `/api/cron/nightly`. Bu nedenle her sprint'in "API'ler ve Server Action'lar" başlığında REST uçları değil, Server Action imzaları ve — varsa — cron rotası listelenir.
3. **`domain/` önce yazılır ve %100 test edilir.** Saf iş mantığı (net, SR, disiplin, hakimiyet, devir, rapor türetme, içgörü kuralları) framework'süz yazılır; Server Action ve cron yalnızca bu test edilmiş fonksiyonları *orkestre eder* (Bölüm 19 katman kuralı).
4. **Migration'lar toplamsaldır.** Tüm şema S0'da kurulur; sonraki sprint'ler yalnızca özelliğe özel *trigger* ve *altyapı* migration'ları ekler (SR trigger'ları S2, foto Storage yapılandırması S4). Bu bir özellik değişikliği değil, sıralamadır.
5. **`app_today()` tek gün tanımıdır.** Tüm `date` yazımları bu fonksiyondan geçer; çıplak `now()::date` hiçbir sprint'te yazılmaz (RT2-03).
6. **Definition of Done her sprint'te geçerlidir** (Bölüm 26.2): domain birim testi, çift-taraflı Zod, 375 px + masaüstü kontrol, dark kontrast, boş/hata/yükleme durumları, 2-tık kuralı ve — veri girişi ise — undo/düzelt/sil + snapshot yeniden-türetimi.

---

## 1. Sprint Haritası ve Bağımlılık Zinciri

| Sprint | Tarih (Böl. 25) | Tek cümlelik teslimat | Zorluk |
|---|---|---|---|
| **S0 — İskelet** | 5–6 Tem | Çalışan boş kabuk: repo, şema, auth, `app_today()`, RLS, yedek iskeleti | Orta |
| **S1 — Program & Yürütme** | 7–10 Tem | v3 seed + Program ekranları + Quick Log (undo/düzelt/sil) + görev durum makinesi | Yüksek |
| **S2 — Hafıza & Komuta** | 11–14 Tem | SR motoru + Yanlış Defteri + nightly cron + Dashboard v1 → **15 Tem canlı** | Çok Yüksek |
| **S3 — Ölçüm** | 15–24 Tem | Deneme Merkezi + Analiz + Dersler/Konular + hakimiyet yüzeyi | Orta–Yüksek |
| **S4 — Zekâ** | 25 Tem – 9 Ağu | Insight R1–R8 + İstatistik grafikleri + türetilmiş raporlar + Ayarlar + foto | Orta |
| **S5 — Cila** | Ağustos (boş vakit) | Could kalemleri + hata düzeltmeleri → Eylül feature-freeze | Düşük |

**Kritik bağımlılıklar (özet):**
- S1'in undo/düzelt akışı, `daily_metrics` snapshot'ının yeniden-türetilmesine bağlıdır → `report.ts` + `discipline.ts` S1'de yazılır, S2 cron'u bunları yeniden kullanır.
- S2 cron'unun **hakimiyet** adımı `mastery.ts`'e (S2) bağlıdır; deneme bileşeni verisi S3'te (Deneme Merkezi) doğduğunda tam etkinleşir — o zamana kadar eksik-veri yeniden-dağıtımı (3.3) devreye girer.
- S2 cron'unun **içgörü** adımı `insight-rules.ts`'e (S4) bağlıdır; adım S2'de iskelet olarak açılır, S4'te doldurulur.
- Tekrar (SR) döngüsünün *yanlış* kolu S2'de (Yanlış Defteri) tam çalışır; *konu* kolunun tetikleyici UI'si (konu tamamlama) S3'te (Konular) gelir — `trg_topic_create_sr` trigger'ı S2'de kurulur ve o ana kadar sessiz bekler.

---

## S0 — İskelet (5–6 Temmuz)

### Amaç
Tek satır özellik kodu içermeyen ama **çalışan, deploy edilmiş ve girişi yapılabilen** iskeleti kurmak. Sprint sonunda uygulama boş bir kabuktur; ama şema, güvenlik, gün tanımı ve yedek mekanizması yerindedir — sonraki her sprint bu temelin üstüne özellik yığar.

### Yapılacak klasörler
- `src/app/(auth)/giris/` — giriş ekranı
- `src/app/(app)/` — korumalı kök (middleware auth); `page.tsx` boş Dashboard kabuğu + layout (üst çubuk + navigasyon)
- `src/db/` — Drizzle şema tanımları, `functions/app_today.sql`, `seed/` (boş, S1'de doldurulur)
- `src/lib/` — Supabase server client, Drizzle db client (`server-only`), auth/session yardımcıları, env doğrulama
- `src/components/` — shadcn/ui taban bileşenleri + tema token'ları (henüz özel bileşen yok)
- `src/stores/` — Zustand UI store iskeleti
- `.github/workflows/` — nightly yedek + ping workflow'u

### Veritabanı migration'ları / seed
- **M-enums:** Bölüm 9'daki tüm native enum'lar (`subject_category`, `program_phase`, `task_type`, `task_status`, `difficulty`, `wa_status`, `sr_ref_type`, `sr_status`, `review_result`, `exam_type`, `insight_severity`, `insight_status`) + taksonomi `check` kısıtları (`mistake_reason`, `insight_type`) + `sr_step check in (1,3,7,14,30)`.
- **M-fn-app_today:** `app_today()` = `(now() AT TIME ZONE 'Europe/Istanbul')::date` (Bölüm 19).
- **M-schema:** Bölüm 10'daki **14 tablonun tamamı** — kolonlar, FK'ler, `unique`/`check` kısıtları, ortak kolonlar (`id`, `user_id`, `created_at`, `updated_at`), `date` default'ları `app_today()`'e bağlı, `exam_subject_results.net` **generated column**, `tasks` devir-tekilliği partial unique kısıtı (RT2-06), `sr_items` XOR + aktif-konu-tekilliği kısıtları.
- **M-indexes:** Bölüm 11.2'deki tüm sıcak-sorgu indeksleri (partial indeksler dahil; `GIN(tags)` bilinçli olarak ertelenir — RT2-20).
- **M-rls:** Her tabloda `owner_all` politikası (Bölüm 12) + Supabase Auth'ta signup kapalı.
- **M-trg-updated_at:** `trg_set_updated_at` — tüm tablolarda `BEFORE UPDATE`.
- **Seed (asgari):** `subjects` (Bölüm 3.1: 6 ders, kategori/soru/renk/sıra) + tek satır `settings` (varsayılanlar: `exam_date=2026-10-04`, hedef net, `daily_review_cap=40`, `sr_debt_threshold=15`, `theme='dark'`). *Not: v3 program seed'i S1'e aittir; burada yalnızca sabit taksonomi + ayar defaultları girilir.*

### API'ler ve Server Action'lar
- **Server Action:** `signIn` / `signOut` (Supabase Auth; kayıt kapalı, tek hesap elle oluşturulur).
- **API rotası:** yok. (`/api/cron/nightly` iskeleti S2'de açılır.)
- **Middleware:** `(app)` grubunu koruyan auth middleware (RLS ikinci hat).

### Servisler
- **Altyapı servisleri:** Supabase server client, Drizzle bağlantısı (`server-only`), env şema doğrulaması (`DATABASE_URL`, `SUPABASE_SERVICE_ROLE`, `CRON_SECRET`, `OWNER_USER_ID`), oturum yardımcıları, **GitHub Actions yedek script'i** (`pg_dump` → sıkıştır → harici artifact + DB ping).
- **Domain servisleri:** yok (S1'de başlar).

### Ekranlar
- **Giriş** (`(auth)/giris`) — e-posta + parola, httpOnly/secure çerezler.
- **Uygulama kabuğu** (`(app)/layout`) — üst çubuk iskeleti (Bölüm 14.2: `Sınava N gün` + faz etiketi + disiplin mini-halka placeholder + içgörü rozeti placeholder), sol sidebar (masaüstü) / alt tab bar (mobil) 8-öğe navigasyon iskeleti, Global FAB (+) yerleşimi (menüsü boş).
- **Boş Dashboard** — yalnızca kabuk; widget'lar S2'de gelir.
- Tema token'ları (Bölüm 13.1 dark-first renk seti, Geist Sans, `tabular-nums`, 8 px ızgara).

### Test kriterleri
- **Birim:** `app_today()` TRT sınırında doğru gün döndürüyor (gece yarısı senaryosu).
- **Entegrasyon:** RLS politikası — yetkisiz erişim reddediliyor; `settings` `unique(user_id)` tek satır garantisi; generated `net` kolonu beklenen değeri üretiyor.
- **E2E (mutlu yol 1/4):** Giriş → boş Dashboard yükleniyor.
- **Altyapı:** GitHub Actions workflow'u manuel tetikte `pg_dump` üretip artifact'a yazıyor; ping DB'yi uyandırıyor.

### Sprint tamamlanma kriterleri
- Giriş yapılabiliyor; boş kabuk Vercel'de deploy'da.
- Şema + RLS + `app_today()` migration'ları uygulanmış; `subjects` + `settings` seed'li.
- İlk `pg_dump` başarıyla alınmış ve restore-edilebilir olduğu doğrulanmış.
- DoD'un altyapı-ilgili maddeleri (dark kontrast, 375 px kabuk, boş/yükleme durumları) geçiyor.

### Tahmini zorluk
**Orta.** Bileşen sayısı yüksek (14 tablo + RLS + CI/yedek) ama tümü iyi bilinen, düşük belirsizlikli kurulum işleri. Tek gerçek incelik `app_today()` gün-sınırı doğruluğu ve service-role/anon anahtar ayrımının baştan doğru kurulması.

---

## S1 — Program & Yürütme (7–10 Temmuz)

### Amaç
Onaylı 82 günlük v3 programı uygulamaya taşımak ve **günün yürütülebildiği** ekranı ayağa kaldırmak: bugünün görevleri görünsün, soru girişi 10 saniyenin altında yapılabilsin ve **her giriş geri alınabilsin/düzeltilebilsin**. Sprint sonunda çekirdek "çalış → kaydet" yarım-döngüsü çalışır (ölç/analiz katmanı S2+).

### Yapılacak klasörler
- `src/app/(app)/program/` — takvim + liste + gün detayı + dinlenme ilanı
- `src/app/(app)/gunluk/` — Günlük Çalışma (görevler + Quick Log + undo/düzelt satırı)
- `src/domain/` — `net.ts`, `discipline.ts`, `carryover.ts`, `report.ts`
- `src/actions/` — çalışma/görev/program Server Action'ları
- `src/db/seed/master-program-v3.json` + dönüştürme script'i

### Veritabanı migration'ları / seed
- **Seed (kritik):** v3 dokümanı → yapılandırılmış JSON → `program_days` (82 satır), `topics` (ders → konu hiyerarşisi), `tasks` (gün görevleri, tekrar blokları, soru hedefleri, faz etiketi, buffer/deneme işaretleri, gün notu). Dönüştürme script'i **sayısal doğrulamalar** yapar (gün=82, görev toplamları, ders kotalarının v3 ile karşılaştırması) + seed önizlemesi (R-7 azaltması).
- **M-trg-task-completed:** `trg_task_completed_at` — `tasks` status → `tamamlandi` olunca `completed_at` yazılır, geri alınınca `null`'lanır.
- Yeni tablo yok (şema S0'da kuruldu).

### API'ler ve Server Action'lar
- `createStudySession` — Quick Log kaydı: Zod parse → transaction (a) `study_sessions` INSERT (`date = app_today()`), (b) bağlı görevde `SUM(question_count)` hedefe ulaştıysa `status='tamamlandi'` — `completed_questions` **kolonu yok**, türetilir (RT2-05) → `revalidatePath`.
- `updateStudySession` / `deleteStudySession` — düzelt/sil; transaction sonrası ilgili günün `daily_metrics` snapshot'ı `report.ts` ile **yeniden türetilir ve upsert edilir** (RT2-04).
- `setTaskStatus` — durum makinesi (Bölüm 6.6): `bekliyor→tamamlandi`, `iptal` (gerekçe notu zorunlu).
- `declareRestDay` — dinlenme günü ilanı (Must): seçili günün görevleri **devir-tavanına çarpmadan** ertesi güne toplu taşınır; `is_rest_day=true` (nötr gün — RT2-13/21).
- API rotası: yok (yazmalar Server Action; okumalar RSC).

### Servisler
- **Domain (saf, %100 test):**
  - `net.ts` — `net = doğru − yanlış/4`.
  - `carryover.ts` — devir kuralları (en fazla 2 devir, devir tekilliği, kısmi tamamlanma SUM türevi) + dinlenme taşıma (tavan-muaf).
  - `discipline.ts` — disiplin skoru + **sıfır-payda nötr gün** mantığı (buffer/dinlenme/sınav → `null`, seri kırılmaz).
  - `report.ts` — bir günün ham kayıtlarından (`study_sessions`, `tasks`) `daily_metrics` snapshot'ının **deterministik türetimi** (düzeltme akışının bağımlı olduğu çekirdek; S2 cron'u yeniden kullanır).
- **Altyapı servisleri:** v3 → JSON dönüştürme + doğrulama script'i; snapshot upsert yardımcısı (`on conflict (user_id, date)`).

### Ekranlar
- **Çalışma Programı** (Bölüm 6.3/15) — takvim görünümü (82 günlük ısı haritası, tamamlanma yüzdesine göre), liste görünümü (faza göre gruplu), gün detayı (devir zinciri + `edited_at`/"düzenlendi" rozeti — RT2-17), **"Dinlenme İlan Et"** aksiyonu. *(Program kaydırma S3/Should.)*
- **Günlük Çalışma** (Bölüm 6.2/15.2) — sol: görev listesi (checkbox + SUM-türevi ilerleme çubukları + `↩ Devir` rozetleri); orta: **Quick Log** (ders ön-seçili → konu autocomplete → D/Y/B stepper'ları → kaynak hatırlı → Kaydet); kayıt sonrası **"Son giriş · Geri Al · Düzenle"** satırı (RT2-04); sağ: günlük hedef çubukları + bugünün tekrar özeti placeholder (tam ekran akış S2).
- **Global FAB → "Soru Girişi"** kapısı aktifleşir (Yanlış/Deneme kapıları S2/S3).

### Test kriterleri
- **Birim:** `net.ts` (formül), `carryover.ts` (2 devir sınırı + kısmi tamamlanma + dinlenme taşıma), `discipline.ts` (sıfır-payda nötr gün), `report.ts` (snapshot türetimi ham veriden).
- **Entegrasyon:** Quick Log transaction'ı (SUM türevi, çift-say yok — RT2-05); düzeltme/silme sonrası snapshot yeniden-türevi; seed doğrulama script'i (gün=82, ders kotaları v3 ile eşleşir — R-7).
- **E2E (mutlu yol 2/4):** Quick Log kaydı **+ Geri Al**.
- **Süre kriteri:** Quick Log girişi kronometreyle **< 10 sn** doğrulanır (R-3).

### Sprint tamamlanma kriterleri
- Bugünün görevleri Günlük Çalışma'da görünüyor; giriş < 10 sn.
- Yanlış giriş **geri alınabiliyor/düzeltilebiliyor** ve ilgili günün snapshot'ı yeniden türetiliyor.
- v3 seed sayısal doğrulamalardan geçmiş.
- Dinlenme günü ilan edilebiliyor ve nötr gün olarak işaretleniyor.

### Tahmini zorluk
**Yüksek.** İki yüksek-riskli kalem burada: (1) v3 → JSON dönüşümünün sayısal doğruluğu (R-7) ve (2) Quick Log + undo/düzelt'in snapshot yeniden-türetimiyle tutarlı çalışması (RT2-04/05). Ayrıca dört domain modülü %100 test kapsamı gerektirir.

---

## S2 — Hafıza & Komuta (11–14 Temmuz)

### Amaç
Çekirdek geri besleme döngüsünü **kapatmak** ve uygulamayı **15 Temmuz sabahı canlı** hâle getirmek: hiçbir tekrar kaçmayan SR motoru, metin-only Yanlış Defteri, iki kez çalışsa bile tek sonuç veren nightly cron ve emir veren Dashboard v1. Bu sprint mimarinin en kritik ve en yüksek riskli parçasıdır.

### Yapılacak klasörler
- `src/app/(app)/tekrarlar/` — SR kuyruğu + tam ekran tekrar akışı
- `src/app/(app)/yanlislar/` — Yanlış Defteri (metin-only)
- `src/app/api/cron/nightly/route.ts` — tek cron rotası
- `src/domain/` — `sr.ts`, `mastery.ts`
- `src/components/` — özel bileşenler: `TekrarKartı`, `DisiplinHalkası`
- `src/actions/` — yanlış + tekrar Server Action'ları

### Veritabanı migration'ları / seed
- **M-trg-wa-create-sr:** `trg_wa_create_sr` — `wrong_answers` AFTER INSERT → `sr_items` (yanlis, step 1, `next_review = app_today()+1`).
- **M-trg-topic-create-sr:** `trg_topic_create_sr` — `topics` AFTER UPDATE, `is_completed` false→true → `sr_items` (konu, step 1); aktif konu maddesi varsa oluşturmaz (idempotent — RT2-09). *Trigger burada kurulur; tetikleyici UI (konu tamamlama) S3'te gelir.*
- **M-trg-wa-resolve:** `trg_wa_resolve` — `sr_reviews` AFTER INSERT, ref_type='yanlis': `hatirladim`→sayaç+1 (2'de `cozuldu`); `kismen`/`unuttum`→sayaç sıfır; `unuttum`→wa `acik` (RT2-10).
- Yeni tablo yok.

### API'ler ve Server Action'lar
- `createWrongAnswer` / `updateWrongAnswer` / `deleteWrongAnswer` — Yanlış Defteri (metin-only; `photo_path` boş kalır — RT2-14). INSERT `trg_wa_create_sr`'yi tetikler.
- `submitReview` — tekrar akışında tek sonucu yazar: `sr_reviews` INSERT + `sr.ts` ile `sr_items.current_step` geçişi; `trg_wa_resolve` çözülmeyi yönetir. Geçişler yerelde biriktirilip her karttan sonra tekil action ile yazılır (ritim ağa kurban edilmez — Bölüm 20).
- **API rotası — `/api/cron/nightly`** (tek cron): `CRON_SECRET` header doğrulaması; **adım-idempotent** sıra (Bölüm 21.1): (1) devir [koşullu, çift kopya yok], (2) `daily_metrics` upsert, (3) hakimiyet [`mastery.ts`], (4) SR önceliklendirme + borç eşiğinde buffer'a tekrar bloğu, (5) **içgörü [iskelet — S4'te doldurulur]**, (6) `program_days.closed_at` mühürle. Tüm INSERT'ler `user_id = env.OWNER_USER_ID` (RT2-07).
- **Telafi yolu:** her sabah ilk sayfa yüklemesinde "dün kapandı mı?" idempotent kontrolü; yalnızca **hafif adımları** (devir, snapshot, mühür) çalıştırır — ağır hakimiyet hesabı telafi kritik-yolunda değildir (RT2-02).

### Servisler
- **Domain (saf, %100 test):**
  - `sr.ts` — 1/3/7/14/30 sabit merdiven geçişleri (`hatirladim→ileri`, `kismen→aynı adım +2 gün`, `unuttum→adım 1 + sinyal`) + çözülme sayacı (**kısmen ve unuttum sıfırlar** — gerçek ardışıklık).
  - `mastery.ts` — hakimiyet skoru (son-50 doğruluk + SR seviye + **normalize deneme bileşeni**) + **eksik-veri ağırlık yeniden dağıtımı** (deneme verisi yokken 100 varsayılmaz — 3.3). *Deneme bileşeni S3'te veriyle beslenene dek yeniden-dağıtım yolu çalışır.*
- **Altyapı servisleri:** cron orkestrasyonu (adım bazlı try/catch + idempotency), telafi kontrolü yardımcısı, SR öncelik/borç hesabı.

### Ekranlar
- **Tekrar Akışı (tam ekran)** (Bölüm 6.7/15.3) — tek kart: konu/yanlış içeriği (**önce gizli, tap/tıkla açılır**; boşluk tuşu yalnızca masaüstü kısayolu — RT2-22); Unuttum(1)/Kısmen(2)/Hatırladım(3); ilerleme `7/12`; 150 ms CSS slide; oturum özeti. Hedef: 12 madde < 5 dk.
- **Yanlış Defteri** (Bölüm 6.8/15.4) — filtre çubuğu + kompakt kart ızgarası; ekleme dialog'u (ders+konu → 6 büyük neden butonu → doğru düşünce → Kaydet, < 30 sn); her kayıt düzenlenebilir/silinebilir. *(Foto alanı S4/Should.)*
- **Dashboard v1** (Bölüm 6.1/15.1) — Bugünün Emri (hero), Tekrar Kuyruğu, Unutma Riski, Trend, Hafta Özeti, Disiplin Halkası; Aktif İçgörü şeridi *yapısı* (içerik S4). *Trend'in deneme kolu S3 verisiyle, içgörü şeridi S4'le tam dolar.*
- **Günlük Çalışma → "Bugünün Tekrarları"** sütunu tam ekran akışa bağlanır.

### Test kriterleri
- **Birim:** `sr.ts` (tüm sonuç × adım kombinasyonları + **kısmen-sıfırlama** senaryosu: `hatırladım→kısmen→hatırladım` çözüldü *saymaz*); `mastery.ts` (normalize + eksik-veri yeniden dağıtımı).
- **Entegrasyon:** trigger'lar (yanlış→SR, çözülme sayacı); cron INSERT'leri **doğru `OWNER_USER_ID` ile**; **nightly idempotency** (iki kez + kısmi-timeout sonrası tek sonuç, çift devir yok — RT2-06); telafi hafif-adım yolu.
- **E2E (mutlu yol 3/4):** tekrar oturumu (giriş → Dashboard → Tekrarı Başlat → oturum sonu).
- **Süre kriteri:** 12 maddelik tekrar oturumu < 5 dk; yanlış girişi < 30 sn.

### Sprint tamamlanma kriterleri
- **15 Temmuz sabahı canlı** — tüm Must kalemleri tamam.
- Foto olmadan yanlış döngüsü uçtan uca çalışıyor (kaydet → SR maddesi → tekrar → çözülme).
- İki kez çalışan cron tek sonuç veriyor; kısmi-timeout sonrası telafi çift devir üretmiyor.
- Dashboard sabah "bugün ne yapmalıyım + ne tekrar etmeliyim" sorularını < 30 sn'de cevaplıyor.

### Tahmini zorluk
**Çok Yüksek.** Mimarinin en zor üçgeni burada birleşir: adım-idempotent cron + telafi (R-6), SR geçiş makinesi ve trigger'lar arası tutarlılık, canlıya çıkış baskısı. İdempotency ve OWNER_USER_ID hataları sessizce veri bozar; bu yüzden entegrasyon test bütçesinin çoğu bu sprint'tedir.

---

## S3 — Ölçüm (15–24 Temmuz)

### Amaç
Döngünün "ölç → analiz et → zayıflığı bul" kolunu inşa etmek: denemeleri normalize kırılımla kaydetmek, otomatik teşhis üretmek ve ders/konu seviyesinde hakimiyet haritasını yüzeye çıkarmak. Bu sprint'ten itibaren **geliştirme günlük ≤ 1,5 saatle sınırlıdır** (R-1); uygulama artık gerçek kullanımdadır.

### Yapılacak klasörler
- `src/app/(app)/denemeler/` — Deneme Merkezi (liste + ekleme)
- `src/app/(app)/denemeler/[id]/analiz/` — Deneme Analizi (türetilmiş)
- `src/app/(app)/analiz/` — Dersler + Konular (İstatistik/Raporlar S4)
- `src/actions/` — deneme + konu + program-kaydırma Server Action'ları

### Veritabanı migration'ları / seed
- Yeni tablo yok (`exams`, `exam_subject_results`, `exam_topic_results` S0'da kuruldu; `net` generated column hazır).
- Yeni trigger yok (konu-SR trigger'ı S2'de kuruldu; bu sprint yalnızca tetikleyici UI'yi sağlar).

### API'ler ve Server Action'lar
- `createExam` — meta + 6 ders satırı (`exam_subject_results`; `net` DB'de generated) + opsiyonel `exam_topic_results` (**doğru + yanlış** — normalizasyon paydası, RT2-11); kayıt sonrası o güne `deneme_analizi` görevi eklenir.
- `updateExam` / `deleteExam` — düzelt/sil (cascade sonuç satırları).
- `setTopicCompleted` — `topics.is_completed` false→true; `trg_topic_create_sr` konu SR maddesini otomatik açar (S2 trigger'ı).
- `shiftProgram` — **program kaydırma (Should)**: seçili günden itibaren kalan plan N gün ötelenir; sınav tarihi sabit, taper otomatik yeniden hizalanır (Bölüm 6.3).
- API rotası: yok (Deneme Analizi bir RSC türetim sayfasıdır — ayrı tablo yok, RT2-16).

### Servisler
- **Domain:** yeni saf modül yok; `net.ts` (S1) ve `mastery.ts` (S2) burada gerçek veriyle beslenir — hakimiyetin deneme bileşeni artık `exam_topic_results`'tan normalize edilerek hesaplanır.
- **Altyapı servisleri:** Deneme Analizi türetim sorguları (`exams` + `exam_subject_results` + `exam_topic_results` üzerinden önceki-deneme karşılaştırması, hedef açığı, boş/yanlış dengesi, konu ısı haritası, aksiyon bloğu).

### Ekranlar
- **Deneme Merkezi** (Bölüm 6.9/15.5) — liste (tarih/ad/tip/toplam net + mini kırılım); ekleme formu (meta + 6 ders D/Y/B stepper + canlı net; opsiyonel konu kırılımı **doğru+yanlış**). Hedef < 2 dk.
- **Deneme Analizi** (Bölüm 6.10) — `denemeler/[id]/analiz` türetilmiş RSC: hero net + hedef açığı, ders karşılaştırma okları, boş/yanlış risk, süre analizi, konu ısı haritası (normalize kırılım varsa), **Aksiyon Bloğu (3 emir)**.
- **Dersler** (Bölüm 6.4) — 6 ders sağlık kartı (ilerleme, doğruluk, açık yanlış, zayıf/güçlü konular, net sparkline, **ağırlık uyum çubuğu = çalışma payı vs kümülatif plan hedefi** — RT2-08).
- **Konular** (Bölüm 6.5) — ders→konu hakimiyet haritası (hakimiyet artan sıralı), filtreler (zayıf/gelişiyor/güçlü, >14 gün dokunulmamış, açık yanlışlı), konu detayı (hakimiyet bileşen dökümü + yanlış kayıtları + SR geçmişi), **konu tamamlama aksiyonu**.
- **Program → "Program Kaydır"** aksiyonu (Should).
- **Global FAB → "Deneme Ekle"** kapısı aktifleşir.

### Test kriterleri
- **Birim:** `mastery.ts` deneme bileşeni normalize (40'ta 4 yanlış ≠ 4'te 4 yanlış); ağırlık yeniden dağıtımının veriyle/veri-yoksuz iki yolu.
- **Entegrasyon:** deneme kaydı (subject sonuçları + net generated + opsiyonel topic sonuçları); `deneme_analizi` görevinin otomatik eklenmesi; `setTopicCompleted` → konu SR maddesi (idempotent, çift oluşmaz).
- **E2E (mutlu yol 4/4):** deneme → analiz (kayıt sonrası otomatik yönlendirme, hero net + aksiyon bloğu görünüyor).

### Sprint tamamlanma kriterleri
- İlk denemeler tam analizle (normalize kırılım dahil) kaydediliyor ve türetilmiş analiz sayfası açılıyor.
- Dersler/Konular hakimiyet skorunu ve plan-kümülatif ağırlık uyumunu gösteriyor.
- Konu tamamlama, konu SR döngüsünü tetikliyor.

### Tahmini zorluk
**Orta–Yüksek.** Deneme formu ve türetilmiş analiz doğrudan; asıl incelik hakimiyetin normalize deneme bileşeni ve **kümülatif plan hedefine göre** ağırlık uyumu (RT2-08/11) — bunların yanlışı yanlış "kritik" alarm üretir. Ayrıca 1,5 saat/gün geliştirme tavanı hızı sınırlar.

---

## S4 — Zekâ (25 Temmuz – 9 Ağustos)

### Amaç
Sistemi "emir veren" hâline getiren zekâ katmanını tamamlamak: deterministik içgörü kuralları, aksiyona bağlı grafikler, türetilmiş raporlar, ayarlanabilir parametreler ve — Should olarak — foto pipeline'ı. Sprint sonunda Dashboard içgörü üretir ve raporlar okuma anında türetilir.

### Yapılacak klasörler
- `src/app/(app)/analiz/istatistik/` — 6 grafik
- `src/app/(app)/analiz/rapor/{hafta,deneme,faz}/[key]/` — türetilmiş RSC raporlar
- `src/app/(app)/ayarlar/` — Ayarlar + JSON dışa/içe aktarım
- `src/domain/insight-rules.ts` — R1–R8
- `src/actions/` — içgörü + ayar + foto Server Action'ları

### Veritabanı migration'ları / seed
- Yeni tablo yok (`insights`, `daily_metrics` S0'da kuruldu; `reports` ve `program_revisions` bilinçli olarak yok — RT2-16/17).
- **Altyapı yapılandırması (foto — Should):** Supabase Storage `wrong-answer-photos` bucket'ı **private** + signed URL + boyut ≤ 5 MB / MIME `image/*` politikaları (Bölüm 12.4). GitHub Actions workflow'una **Storage foto senkronu** eklenir.

### API'ler ve Server Action'lar
- **Cron içgörü adımının doldurulması:** `/api/cron/nightly` step 5 artık `insight-rules.ts`'i çağırır; `insights` `dedupe_key` ile tekrar-üretim engellenir, koşul kalkınca `cozuldu`.
- `markInsightRead` / `archiveInsight` — içgörü yaşam döngüsü (`aktif→okundu/arsiv`).
- `updateSettings` — Bölüm 6.13 tüm parametreleri (sınav tarihi, hedef netler, günlük soru hedefleri, ders ağırlıkları, `daily_review_cap`, `sr_debt_threshold`, tema, şifre değiştir).
- `exportDataJson` / `importDataJson` — tek-tık JSON dışa/içe aktarım (tüm tablolar; kullanıcı-tetikli anlık yedek — RT2-01 tamamlayıcısı).
- `uploadWrongAnswerPhoto` (Should) — istemcide sıkıştırma (≤ 300 KB) → private bucket → `wrong_answers.photo_path`.

### Servisler
- **Domain (saf, %100 test):** `insight-rules.ts` — R1–R8 (R2/R3 net trendleri, R4 tekrar borcu, R5 davranışsal neden, R6 süre, **R7 faz-farkında ağırlık sapması** [kümülatif plan hedefi; Temel'de `kritik` kapalı — RT2-08], R8 devir tıkanması).
- **Altyapı servisleri:** rapor türetim sorguları (`report.ts` üzerinden haftalık/deneme/faz — okuma anında, ayrı tablo yok); grafik veri hazırlayıcıları; foto sıkıştırma + signed URL yardımcısı.

### Ekranlar
- **İstatistik** (Bölüm 6.11/15.6) — 6 Recharts grafiği (dynamic import): deneme net trendi, günlük soru hacmi, ders doğruluk karşılaştırma, çalışma ısı takvimi, hata nedeni dağılımı, ağırlık uyumu; **her grafiğin altında tek satır otomatik yorum + aksiyon linki**.
- **Raporlar** (Bölüm 6.12) — `rapor/hafta/[isoHafta]`, `rapor/deneme/[examId]`, `rapor/faz/[faz]`: türetilmiş RSC sayfaları (ters kronolojik liste + okuma-anı hesap). Faz bitince Dashboard'da "faz kapandı" bildirimi.
- **Ayarlar** (Bölüm 6.13) — tüm parametreler + JSON dışa/içe aktarım. *(S0 seed'i tüm defaultları sağladığından bu ekranın gecikmesi önceki sprint'leri bloklamaz.)*
- **Dashboard Aktif İçgörü şeridi** — artık gerçek içgörülerle dolu (en yüksek şiddetli aktif içgörü).
- **Yanlış Defteri foto alanı** (Should) — ekleme/detayda opsiyonel foto + küçük önizleme.

### Test kriterleri
- **Birim:** `insight-rules.ts` R1–R8 tümü (özellikle **R7 faz-farkında**: Temel fazda `kritik` üretmediği, kümülatif plan hedefine göre ölçtüğü); rapor türetme (`daily_metrics`/`exams`'ten haftalık/faz).
- **Entegrasyon:** cron içgörü adımı `dedupe_key` tekilliği (aynı hafta çift içgörü yok); koşul kalkınca `cozuldu`; foto upload boyut/MIME kısıtı + signed URL erişimi; JSON export→import round-trip veri bütünlüğü.
- **Regresyon:** cron'un içgörü adımı eklendikten sonra idempotency ve telafi hafif-adım ayrımı bozulmadı.

### Sprint tamamlanma kriterleri
- Dashboard gerçek içgörü üretiyor; şerit en yüksek öncelikli aktif içgörüyü gösteriyor.
- Haftalık/deneme/faz raporları okuma anında türetiliyor (ayrı tablo yok).
- Ayarlar tüm parametreleri düzenliyor; JSON dışa/içe aktarım round-trip geçiyor.
- Foto pipeline'ı (Should) private bucket + signed URL ile çalışıyor.

### Tahmini zorluk
**Orta.** Kurallar ve grafikler deterministik ve iyi tanımlı; risk yüzeyi görece düşük çünkü ağır cron/idempotency altyapısı S2'de oturdu. Tek dikkat: R7'nin faz-farkındalığını doğru kurmak (yanlışı alarm körlüğü yaratır) ve foto pipeline'ının bütçeyi çekirdekten çalmaması.

---

## S5 — Cila (Ağustos, boş vakit)

### Amaç
Çekirdek sistem tamamlandıktan sonra kalan Could kalemlerini ve hata düzeltmelerini yalnızca **buffer/dinlenme alanlarında** eklemek. **Eylül'de geliştirme durur (feature-freeze)**; bu sprint'in tek görevi Eylül'e temiz bir sistemle girmektir.

### Yapılacak klasörler
- Mevcut klasörlerde iyileştirme; yeni özellik klasörü açılmaz (Could kalemleri mevcut yapıya oturur).

### Veritabanı migration'ları / seed
- Yeni tablo/trigger yok. Taksonomi ayarları (gerekirse) `text + check` tek-satır güncellemesiyle yapılır — enum yerine bu seçim (RT2-18) sayesinde Eylül'de bile deploy riski doğurmaz.

### API'ler ve Server Action'lar
- Yeni yazma yüzeyi yok; mevcut action'larda hata düzeltmeleri.

### Servisler
- Yeni domain modülü yok; mevcut modüllerde regresyon düzeltmeleri.

### Ekranlar (Could — Bölüm 24)
- Insight R5–R8'in geri kalan cilası (ana R1–R8 S4'te tamam), ısı takvimi ince ayarı, **komut paleti (⌘K)**, **light tema**, **PDF dışa aktarım**. Hepsi Could; yalnızca boş vakit elverirse.
- Genel hata düzeltmeleri ve küçük UX pürüzleri.

### Test kriterleri
- Eklenen her Could kalemi için ilgili DoD (Bölüm 26.2) tam geçer.
- Regresyon: çekirdek döngü (Quick Log, SR, cron, deneme) hiçbir cilada bozulmaz.

### Sprint tamamlanma kriterleri
- Bilinen çekirdek hatalar kapalı.
- Eklenen Could kalemleri kararlı; eklenmeyenler sorunsuzca dışarıda bırakılmış.
- **Eylül girişinde sistem donduruldu** — feature-freeze başlıyor.

### Tahmini zorluk
**Düşük.** İçerik tümüyle opsiyonel ve mevcut sağlam iskeletin üstüne binen düşük-riskli işler. Asıl "zorluk" teknik değil disiplin: kapsam kaymasına (R-2) izin vermeden freeze'e ulaşmak.

---

## Ek A — Domain Modülü × Sprint Matrisi

| Domain modülü | Yazıldığı sprint | İlk kullanan | Notlar |
|---|---|---|---|
| `net.ts` | S1 | Quick Log / Deneme | Trivial, erken ve %100 test |
| `discipline.ts` | S1 | Snapshot yeniden-türevi | Sıfır-payda nötr gün |
| `carryover.ts` | S1 | Dinlenme taşıma (S1) / cron devir (S2) | Tekillik pure logic |
| `report.ts` | S1 | Düzeltme re-derive (S1) / cron (S2) | Snapshot türetimi |
| `sr.ts` | S2 | Tekrar akışı | Merdiven + çözülme sayacı |
| `mastery.ts` | S2 | Cron hakimiyet adımı | Deneme bileşeni S3'te beslenir |
| `insight-rules.ts` | S4 | Cron içgörü adımı | R7 faz-farkında |

## Ek B — Migration/Trigger × Sprint Matrisi

| Migration / Trigger | Sprint | Gerekçe |
|---|---|---|
| Enums + taksonomiler + `app_today()` + 14 tablo + indeksler + RLS + `trg_set_updated_at` | S0 | Tam şema temeli |
| `subjects` + `settings` seed | S0 | Sabit taksonomi + defaultlar |
| v3 → `program_days`/`topics`/`tasks` seed | S1 | Program omurgası |
| `trg_task_completed_at` | S1 | Görev durum makinesi |
| `trg_wa_create_sr`, `trg_topic_create_sr`, `trg_wa_resolve` | S2 | SR bütünlük refleksleri |
| Storage `wrong-answer-photos` + foto senkronu | S4 | Foto (Should) |

## Ek C — Riskin Sprint'e Düşüşü (Bölüm 27 ile hizalı)

| Risk | Birincil sprint | Bu plandaki azaltma |
|---|---|---|
| R-7 v3→JSON dönüşüm hatası | S1 | Seed doğrulama script'i + önizleme |
| R-3 veri girişinin terki | S1 | Quick Log < 10 sn kronometre kriteri |
| R-6 cron aksaması/kısmi-timeout | S2 | Adım-idempotent + telafi + devir tekilliği testleri |
| R-8 gün sınırı/TRT | S0 (baştan) | `app_today()` + gece-yarısı birim testi |
| R-9 programın sabote edilmesi | S3/S4 | R7 faz-farkında (Temel'de kritik kapalı) |
| R-5 SR starvation | S2 | Tavan + öncelik + buffer geri-beslemesi |
| R-1 geliştirmenin çalışmayı yemesi | S3+ | Günlük ≤ 1,5 sa tavanı + Eylül freeze (S5) |

---

*KPSS OS — Implementation Plan v1.0 · 5 Temmuz 2026. Kaynak mimari Architecture Final v1.0 değiştirilmeden, hiçbir özellik eklenip çıkarılmadan yalnızca geliştirme sırasına dökülmüştür. Sprint sınırları ve tarihleri Bölüm 25'ten; öncelikler Bölüm 24'ten; teknik içerik Bölüm 6–23'ten alınmıştır.*
