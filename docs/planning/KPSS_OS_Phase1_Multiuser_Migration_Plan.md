# KPSS-OS — Phase 1 Implementation Plan: Multi-User Migration

| Alan | Bilgi |
|---|---|
| **Kaynak** | `docs/architecture/KPSS_OS_Architecture_v2.0.md` Bölüm 5 (Faz 1) ve Bölüm 17 |
| **Belge tipi** | Teknik migration planı — **kod değişikliği bu dokümanla başlamaz**, onaydan sonra sprint'ler tek tek uygulanır |
| **Kapsam** | v1'in tek-kullanıcı varsayımlarından arınma + framework-bağımsız domain/application katmanı |
| **Tarih** | 16 Ağustos 2026 |

---

## 0. SPRINT STATUS (canonical — detay için §13)

Bu tablo Phase 1'in güncel, doğrulanmış durumudur. P1-C ve P1-D, 2026-08-16 tarihinde ayrı bir closure-verification turunda (kod okuma + canlı DB'ye karşı hedefli/tam test koşusu + typecheck/lint/build) doğrulanmıştır; P1-A/P1-B'nin durumu aynı turda dosya/kod incelemesiyle teyit edilmiştir (ayrı, resmi bir closure turu değildir). P1-E/F/G için ilgili dosyaların yokluğu doğrudan doğrulanmıştır.

| Sprint | Durum | Not |
|---|---|---|
| P1-A — Domain/Application Extraction | **COMPLETE** | `src/application/*.ts` (18 dosya) mevcut; `src/actions/*.ts` ince adapter'a indirgenmiş. Henüz commit edilmemiş (working tree). |
| P1-B — Global Catalog Migration A (additive) | **COMPLETE** | Migration `0016`/`0017` uygulanmış (journal'da kayıtlı); backfill doğrulama guard'ı (satır sayısı/completion/mastery/orphan) geçmiş. |
| P1-C — Application kodu `user_topic_progress`'e geçer | **COMPLETE** | Bkz. §13 P1-C alt bölümü — closure-verification 2026-08-16'da tamamlandı, 594/594 test yeşil. |
| P1-D — Global Catalog Migration B (destructive cleanup) | **COMPLETE** | Bkz. §13 P1-D alt bölümü — **kabul edilmiş historical deviation**: planlanan pre-destructive bake süresi uygulanmadı (bkz. not). |
| P1-E — Auth: Signup + Profiles | **NOT STARTED** | `giris/actions.ts`'te `signUp` kasıtlı yok (dosya içi yorum bunu doğruluyor); `/kayit` sayfası yok; `src/db/schema/profiles.ts` yok. |
| P1-F — Program Provisioning at Signup | **NOT STARTED** | `src/application/program-provisioning.ts` yok. |
| P1-G — Cron Multi-User Loop | **NOT STARTED** | `src/app/api/cron/nightly/route.ts` hâlâ tek `env.OWNER_USER_ID` çağrısı yapıyor; `src/lib/env.ts`'te `OWNER_USER_ID` hâlâ zorunlu. |

**P1-D bake-süresi deviation kaydı:** §13 P1-D'nin acceptance kriteri, destructive migration'dan önce P1-C'nin "en az birkaç gün gerçek kullanımda" bake edilmesini şart koşuyordu (risk azaltma — R1). Migration `0016`–`0021` aynı oturumda, art arda (journal timestamp'leri birbirine saniyeler mesafede) uygulanmıştır — ayrı bir bake döneminden geçilmemiştir. Bu, **2026-08-16'da bilinçli olarak kabul edilmiş bir risk kararıdır** (henüz gerçek prod trafiği/ikinci kullanıcı olmadığı için düşük-etki), bir başarı kriterinin gizlenmesi değil — geriye dönük rollback/re-apply YAPILMAMIŞTIR ve yapılmayacaktır.

**Kalan teknik borç (P1-B/P1-C'den, P1-G öncesi çözülmesi gereken):** `src/application/cron.ts`'teki `stepMastery`, her kullanıcı için **global kataloğun tamamını** (bugün 104 konu) tek tek `user_topic_progress`'e upsert ediyor (bkz. fonksiyon içi yorum, "P1-B: topics global katalog olduğundan..."). Kullanıcı sayısı arttığında ve P1-G ile nightly cron gerçekten çok-kullanıcılı bir döngüye dönüştüğünde bu, kullanıcı başına ~104 upsert × kullanıcı sayısı anlamına gelir — mevcut Risk Register R3 (maxDuration=60 aşımı) ile doğrudan bağlantılı ama R3'ten daha spesifik bir kaynak. **P1-G'ye başlamadan önce batch upsert veya bounded/incremental processing (ör. yalnızca son N günde çalışılmış konular, ya da chunked batch'ler) değerlendirilmelidir.** Bu görev kapsamında ÇÖZÜLMEMİŞTİR — yalnızca görünür kılınmıştır (bkz. Risk Register R9, §12).

---

## 1. CURRENT STATE FINDINGS

Repo incelemesinden (schema, migrations, actions, cron, seed, RLS SQL) doğrulanmış bulgular:

| # | Bulgu | Kanıt |
|---|---|---|
| F1 | `subjects`/`topics` kullanıcı başına kopyalanan satırlar; `is_completed`/`mastery_score`/`mastery_components` **doğrudan `topics` satırında** yaşıyor | `src/db/schema/subjects.ts`, `topics.ts`; `src/db/seed/index.ts`, `program.ts` (`userId: ownerUserId` ile insert) |
| F2 | `topics` üzerindeki `unique(subject_id, name)` kısıtı **zaten `user_id`'den bağımsız** — global tabloya geçişte bu kısıt hiç değişmeden çalışır | `src/db/schema/topics.ts:21` |
| F3 | `subjects` üzerindeki `unique(user_id, name)` kısıtı user-scoped — global geçişte `unique(name)`'e daralmalı | `src/db/schema/subjects.ts:18` |
| F4 | Diğer 12 tablo (`program_days`, `tasks`, `study_sessions`, `wrong_answers`, `sr_items`, `sr_reviews`, `exams`, `exam_subject_results`, `exam_topic_results`, `insights`, `daily_metrics`, `settings`) **zaten doğru şekilde `user_id`-scoped**; RLS `owner_all` (`user_id = auth.uid()`) politikası çok-kullanıcıda hiçbir değişiklik olmadan doğru çalışır | `src/db/migrations/0002_rls_policies.sql` |
| F5 | `src/db/rls-client.ts`'in `withRlsDb(authenticatedUserId, ...)` deseni zaten **per-request** kullanıcı kimliği enjekte ediyor — tek kullanıcıya özel bir varsayım YOK; `authenticatedUserId` bugün her zaman gerçek oturum sahibinin id'si (`getAuthenticatedUser()`'dan gelir), sabit değil | `src/db/rls-client.ts`, `src/actions/study-sessions.ts` (`getAuthenticatedUserId()`) |
| F6 | `closeYesterdayIfNeeded(ownerId)` **zaten** gerçek oturum sahibinin `user.id`'siyle çağrılıyor — bu yol tek-kullanıcı varsayımı taşımıyor | `src/app/(app)/layout.tsx:77` — `closeYesterdayIfNeeded(user.id)` |
| F7 | `runFullNightlyClosing(ownerId)` **yalnızca** `/api/cron/nightly/route.ts`'ten `env.OWNER_USER_ID` ile çağrılıyor — tek gerçek tek-kullanıcı varsayımı burada | `src/app/api/cron/nightly/route.ts:23` |
| F8 | `env.OWNER_USER_ID` zorunlu env değişkeni; `db/seed/index.ts` ve `program.ts` da aynı değişkene bağımlı | `src/lib/env.ts:25`, seed script'leri |
| F9 | Kayıt kapalı — `giris/actions.ts`'te yalnızca `signIn`/`signOut` var, `signUp` kasıtlı yok | `src/app/(auth)/giris/actions.ts` |
| F10 | Server Action dosyalarında **zaten** iş mantığı/adapter ayrımı var: her `src/actions/*.ts` dosyasında `"use server"` altında, Next.js'e bağımlı olmayan bir `*Core(tx, userId, data)` fonksiyonu (transaction + Drizzle dışında hiçbir framework import etmiyor) ve onu saran ince bir `"use server"` fonksiyonu (Zod parse, `getAuthenticatedUserId()`, `revalidatePath`) bulunuyor | `src/actions/study-sessions.ts` (`createStudySessionCore` vs `createStudySession`), `topics.ts` (`setTopicCompletedCore`) |
| F11 | `trg_topic_create_sr` DB trigger'ı `topics.is_completed` üzerinde, `NEW.user_id`/`NEW.id` kullanarak çalışıyor — `topics` global olduğunda bu trigger'ın **taşınması zorunlu** | `src/db/migrations/0005_trg_topic_create_sr.sql` |
| F12 | `topics.masteryScore`/`isCompleted`/`masteryComponents` alanlarına dokunan tam dosya listesi grep ile doğrulandı (12 üretim dosyası) | Bölüm 8, tablo |
| F13 | `docs/knowledge-engine/*` (içerik-üretim) ve `atlas-teaching-system.md` (harita bileşenleri) bu migrasyondan **etkilenmiyor** — ayrı bounded context, tek-kullanıcı varsayımı taşımıyorlar | `Knowledge_Engine_Technical_Architecture.md` §12.3 (RLS zaten rol-bazlı tasarlanmış, `auth.uid()` deseni bozulmuyor) |

**Sonuç:** Şemanın büyük kısmı (12/14 tablo) zaten çok-kullanıcıya hazır. Gerçek iş yalnızca (a) `subjects`/`topics` katalog ayrımı, (b) cron'un tek-kullanıcı çağrı noktası, (c) auth/signup, (d) domain/application katman ayrımı.

---

## 2. SINGLE-USER ASSUMPTIONS (dosya/dizin bazında)

| Konum | Varsayım | Migration/temizlik |
|---|---|---|
| `src/db/schema/subjects.ts`, `topics.ts` | Katalog verisi kullanıcı başına kopyalanıyor | Bölüm 5, P1-B/P1-D |
| `src/db/migrations/0005_trg_topic_create_sr.sql` | Trigger `topics.user_id`'ye bağımlı | Bölüm 5, P1-C |
| `src/app/api/cron/nightly/route.ts:23` | `env.OWNER_USER_ID` ile tek kullanıcı çağrısı | Bölüm 6/9, P1-G |
| `src/lib/env.ts:25` | `OWNER_USER_ID` zorunlu env | P1-G sonunda kaldırılır |
| `src/db/seed/index.ts`, `src/db/seed/program.ts` | Tek-seferlik admin script, `OWNER_USER_ID`'ye yazıyor | `subjects`/`topics` kısmı → tek seferlik **global** seed'e döner (kullanıcı parametresi kalkar); `program_days`/`tasks` kısmı → P1-F ile "yeni kullanıcı provisioning" fonksiyonuna dönüşür |
| `src/app/(auth)/giris/actions.ts` | `signUp` kasıtlı yok, kayıt kapalı | P1-E |
| Supabase Dashboard (proje config, kod değil) | Auth → signup disabled | P1-E sonunda config değişikliği (ops adımı) |
| `README.md` §Kurulum adım 5 | "Supabase Dashboard'dan **tek** hesabı elle oluşturun" | P1-E sonrası güncellenir (bu planın kapsamı dışında, ayrı küçük iş) |

**Bulunmayan/doğrulanan yok-varsayımlar:** `src/domain/*.ts` içinde hiçbir dosyada kullanıcı sayısına dair varsayım yok (saf fonksiyonlar zaten parametrik) — domain katmanı bu migrasyondan etkilenmiyor, yalnızca fiziksel konumu değişebilir (Bölüm 8).

---

## 3. TARGET PHASE-1 ARCHITECTURE

```
┌───────────────────────────────── apps/web (Next.js, tek deploy) ──────────────────────────────────┐
│                                                                                                        │
│  src/app/**                    src/actions/**  (ADAPTER — framework sınırı burada:                   │
│  RSC sayfaları, route'lar  ──►  "use server" / Route Handler / Server Component)                      │
│                                  Zod parse → getAuthenticatedUserId() → application/* çağırır          │
│                                  → revalidatePath → ActionResult                                       │
│                                          │                                                             │
│                                          ▼                                                             │
│                                 src/application/**  (USE-CASE — Next.js'ten BAĞIMSIZ,                 │
│                                  PERSISTENCE'TEN BAĞIMSIZ DEĞİL — bkz. Dependency Model notu aşağıda)  │
│                                  *Core fonksiyonlar: (tx, userId, data) → sonuç                        │
│                                          │                              │                              │
│                                          │ (saf hesap gereken bazı      │ (HER zaman — persistence)    │
│                                          │  use-case'lerde: sr, mastery,│                              │
│                                          │  carryover, report, workbook)│                              │
│                                          ▼                              ▼                              │
│                                 src/domain/**                  src/db/**  (INFRASTRUCTURE, DEĞİŞMEDİ) │
│                                  saf iş mantığı — HİÇBİR         schema, rls-client (withRlsDb),       │
│                                  I/O yok, DEĞİŞMEDİ              client (service-role)                 │
│                                  net, sr, mastery, discipline,                                         │
│                                  carryover, insight-rules,       domain/** BUNA HİÇ BAĞLI DEĞİL         │
│                                  report, photo-path, workbook    (persistence-bağımsız)                │
└──────────────────────────────────────────┬────────────────────────────────────────────────────────────┘
                                            ▼
┌────────────────────────────── SUPABASE POSTGRES ─────────────────────────────────────────┐
│  GLOBAL (RLS: read-all-authenticated, yazma yalnızca service-role):                        │
│    subjects · topics                                                                        │
│  USER-OWNED (RLS: owner_all, user_id = auth.uid() — DEĞİŞMEDİ):                             │
│    profiles(yeni) · user_topic_progress(yeni) · settings · program_days · tasks ·           │
│    study_sessions · wrong_answers · sr_items · sr_reviews · exams ·                         │
│    exam_subject_results · exam_topic_results · insights · daily_metrics                    │
│  Supabase Auth: signup açık (P1-E) — auth.users insert → trigger → profiles satırı          │
└──────────────────────────────────────────┬──────────────────────────────────────────────────┘
                                            ▼
┌────────────────────── /api/cron/nightly (Vercel Cron) ───────────────────────────────────┐
│  SELECT DISTINCT user_id FROM program_days WHERE date=yesterday AND closed_at IS NULL      │
│  → her user_id için runFullNightlyClosing(userId) (per-user try/catch izolasyonu)          │
│  (Redis/queue YOK — closed_at zaten doğal, idempotent bir "bekleyen iş" kuyruğu — Bölüm 9)  │
└────────────────────────────────────────────────────────────────────────────────────────────┘
```

**Dependency Model (P1-A.1 düzeltmesi):** P1-A raporu bunu yanlışlıkla doğrusal bir zincir (`Application → Domain → Infrastructure`) olarak göstermişti — bu bir "Clean Architecture" iddiası değildir ve gerçek bağımlılık grafiğiyle uyuşmuyordu. Gerçek model:

- **Adapter → Application:** her zaman.
- **Application → Domain:** yalnızca saf hesaplama gerektiren use-case'lerde (SR geçişi, hakimiyet skoru, devir kararı, günlük metrik türetimi, workbook kart durumu) — CRUD-ağırlıklı use-case'ler (konu tamamlama, yanlış defteri, deneme, ayarlar, içgörü durumu) domain'e hiç uğramaz.
- **Application → Infrastructure (Drizzle tx/schema):** HER zaman — her use-case, sonucu kalıcı hâle getirmek için `db/schema` + `RlsTx`'i doğrudan kullanır.
- **Domain → Infrastructure:** ASLA. `domain/**` DB'yi hiç bilmez; bu, persistence-bağımsızlığın gerçek kanıtıdır.

Yani `application/**` **framework-bağımsızdır** (Next.js/React/Supabase-client/`server-only` bilmez — P1-A.1 ile ESLint'te zorlanıyor) ama **persistence-bağımsız değildir** (Drizzle/`db/schema`'ya doğrudan bağımlıdır). Bu bilinçli bir KISS kararıdır: her küçük sorgu için repository/port interface'i eklemek bugünkü ölçekte gereksiz ceremony olurdu (bkz. Bölüm 8 "Repository/Port Sınırları"). Gerçek bir bağımsız backend/runtime çıkarımı (Bölüm 12 tetikleyicisi) başladığında bu sınır yeniden değerlendirilecektir — bugün prematüre bir soyutlama eklenmez.

**Not:** Bu, `docs/architecture/KPSS_OS_Architecture_v2.0.md` Bölüm 3'ün (Final Target) **Faz 1 kesiti**dir — `apps/realtime`, `apps/ai-worker`, Redis, ayrık NestJS servisi bu fazda YOKTUR; yalnızca `application/` katmanının fiziksel ayrımı, ileride bu katmanın başka bir runtime'a (NestJS dahil) taşınabilmesini kod-seviyesinde mümkün kılar.

---

## 4. TARGET DIRECTORY STRUCTURE

```
src/
├── app/                          # DEĞİŞMEDİ — Next.js route'ları, sayfalar
├── actions/                      # İNCELTİLDİ — yalnızca adapter kalır
│   ├── study-sessions.ts         #   "use server" + Zod + auth + application/* çağrısı + revalidatePath
│   ├── topics.ts
│   ├── wrong-answers.ts
│   ├── tasks.ts
│   ├── sr.ts
│   ├── exams.ts
│   ├── program.ts
│   ├── insights.ts
│   ├── settings.ts
│   ├── data-export.ts
│   ├── data-import.ts
│   └── cron.ts                   #   route handler adapter'ı (auth: CRON_SECRET, application/cron çağrısı)
├── application/                  # YENİ — use-case katmanı, Next.js import ETMEZ
│   ├── study-sessions.ts         #   bugünkü createStudySessionCore/updateStudySessionCore/deleteStudySessionCore
│   ├── topics.ts                 #   bugünkü setTopicCompletedCore
│   ├── wrong-answers.ts
│   ├── tasks.ts
│   ├── sr.ts
│   ├── exams.ts
│   ├── program.ts
│   ├── program-provisioning.ts   #   YENİ — P1-F, yeni kullanıcı için program üretimi
│   ├── insights.ts
│   ├── settings.ts
│   ├── data-export.ts
│   ├── data-import.ts
│   └── cron.ts                   #   bugünkü runFullNightlyClosing/closeYesterdayIfNeeded + P1-G'de eklenen "pending users" sorgusu
├── domain/                       # DEĞİŞMEDİ — net, sr, mastery, discipline, carryover, insight-rules, report
├── db/
│   ├── schema/
│   │   ├── subjects.ts           # DEĞİŞTİ (P1-D) — user_id yok, unique(name)
│   │   ├── topics.ts             # DEĞİŞTİ (P1-D) — user_id/is_completed/mastery_* yok
│   │   ├── user-topic-progress.ts # YENİ (P1-B)
│   │   ├── profiles.ts           # YENİ (P1-E)
│   │   └── ... (diğerleri DEĞİŞMEDİ)
│   ├── migrations/                # yeni ardışık migration dosyaları (Bölüm 6)
│   ├── seed/
│   │   ├── index.ts               # DEĞİŞTİ — subjects artık kullanıcı parametresi almaz (global tek-seferlik seed)
│   │   └── program.ts             # DEĞİŞTİ — topics kısmı global seed'e taşınır; program_days/tasks kısmı application/program-provisioning.ts'e taşınır (script sadece onu çağıran ince bir CLI kalır, admin-only)
│   ├── rls-client.ts              # DEĞİŞMEDİ
│   └── client.ts                  # DEĞİŞMEDİ
└── lib/
    └── env.ts                     # DEĞİŞTİ — OWNER_USER_ID P1-G sonunda kaldırılır
```

**Katman kuralı (invariant, P1-A.1 ile ESLint'te zorlanıyor):** `application/**` ve `domain/**` hiçbir dosyası `next/*`, `react`, `"use server"`, `server-only`, `@supabase/supabase-js`/`@supabase/ssr`, `@/lib/supabase/*` import edemez. Yalnızca `actions/**` ve gelecekteki `app/api/**` bunları import edebilir. `domain/**` ayrıca Drizzle/`db/*`'ye de bağımlı olamaz (persistence-bağımsız); `application/**` bu kısıttan MUAFTIR — Drizzle/`db/schema`/`RlsTx`'e doğrudan bağımlı kalabilir (bilinçli KISS kararı, "Dependency Model" notuna bkz. Bölüm 3). Bu kural mevcut `domain/` katman kuralının (`KPSS_OS_Architecture_Final_v1.0.md` §19) `application/`'a genişletilmiş hâlidir.

---

## 5. DATA MODEL CHANGES

| Tablo | Değişiklik | Detay |
|---|---|---|
| `subjects` | **DEĞİŞTİ** | DROP `user_id` kolonu; DROP `unique(user_id, name)`; ADD `unique(name)`. `category`/`exam_question_count`/`color`/`sort_order` DEĞİŞMEDİ. RLS: `owner_all` → `read_all_authenticated` (select-only, insert/update/delete yok) |
| `topics` | **DEĞİŞTİ** | DROP `user_id`, `is_completed`, `mastery_score`, `mastery_components` kolonları (+ ilgili check kısıtı). `unique(subject_id, name)` **DEĞİŞMEDİ** (zaten user_id'den bağımsızdı — F2). RLS: `owner_all` → `read_all_authenticated` |
| `user_topic_progress` | **YENİ** | `id, user_id, topic_id (FK→topics.id, on delete cascade), is_completed (bool, default false), mastery_score (smallint, default 0, check 0-100), mastery_components (jsonb), created_at, updated_at`. `unique(user_id, topic_id)`. RLS: `owner_all` (mevcut şablonla birebir) |
| `profiles` | **YENİ** | `id (uuid, PK, references auth.users.id on delete cascade), email (text), display_name (text, null), created_at, updated_at`. RLS: `id = auth.uid()` (select/update); insert yalnızca `handle_new_user()` trigger'ından (service context) |
| `program_days`, `tasks`, `study_sessions`, `wrong_answers`, `sr_items`, `sr_reviews`, `exams`, `exam_subject_results`, `exam_topic_results`, `insights`, `daily_metrics`, `settings` | **DEĞİŞMEDİ** | Zaten `user_id`-scoped, RLS zaten doğru (F4). "Mevcut tabloları doğrudan silme" talimatına uygun — bu 12 tabloya hiç dokunulmuyor |
| `trg_topic_create_sr` | **TAŞINDI** | `topics AFTER UPDATE` → `user_topic_progress AFTER UPDATE`; `NEW.id`→`NEW.topic_id`, `NEW.user_id` aynı kalır (artık gerçek sahibi bu tablo) |

---

## 6. MIGRATION SEQUENCE

Mevcut üretim verisi tek kullanıcıya ait (küçük hacim: 6 `subjects`, ~104 `topics`) — bu, **tam dual-write mekanizmasını gereksiz kılıyor**; onun yerine standart **expand → kod geçişi → contract** sırası kullanılır (aşağıda gerekçesiyle). İleride, gerçek çok-kullanıcı trafiği varken yapılacak şema değişiklikleri için dual-write daha uygun olabilir — bu, o zamanki hacme göre yeniden değerlendirilir.

```
Migration A (P1-B, additive — mevcut davranışı BOZMAZ)
  ├─ CREATE TABLE user_topic_progress (+ RLS owner_all)
  ├─ INSERT INTO user_topic_progress (user_id, topic_id, is_completed, mastery_score, mastery_components)
  │    SELECT user_id, id, is_completed, mastery_score, mastery_components FROM topics
  │    (backfill — mevcut owner'ın ~104 satırı kopyalanır, topics'teki eski kolonlar SİLİNMEZ)
  └─ CREATE TABLE profiles (+ trigger handle_new_user + RLS)  [P1-E ile birlikte de yapılabilir]

  ↓ DOĞRULAMA: SELECT count(*) user_topic_progress = SELECT count(*) topics (owner için) — eşit olmalı

Kod geçişi (P1-C, cutover — eski kolonlar DB'de duruyor, kod artık onları kullanmıyor)
  ├─ application/topics.ts, application/cron.ts → user_topic_progress'e yazar/okur
  ├─ analiz/* data.ts dosyaları → user_topic_progress join'iyle okur
  └─ trg_topic_create_sr → user_topic_progress üzerine taşınır

  ↓ BAKE SÜRESİ: gerçek kullanımda birkaç gün sorunsuz çalışmalı (konu tamamlama, hakimiyet cron'u)

Migration B (P1-D, destructive — yalnızca bake sonrası)
  ├─ ALTER TABLE topics DROP COLUMN is_completed, mastery_score, mastery_components, user_id
  ├─ ALTER TABLE subjects DROP COLUMN user_id; DROP CONSTRAINT ...user_id_name_key; ADD UNIQUE(name)
  └─ RLS: owner_all → read_all_authenticated (subjects, topics)

Cleanup (P1-G sonu)
  └─ env.ts'ten OWNER_USER_ID kaldırılır; .env.example, Vercel env config güncellenir
```

**Veri kaybı önleme:** Migration A saf ekleme; Migration B yalnızca P1-C'nin gerçek kullanımda doğrulanmasından SONRA çalışır. Migration B öncesi manuel bir `pg_dump` (mevcut GitHub Actions nightly yedeğine ek olarak) alınması önerilir — geri dönüş DB seviyesinde garantili olsun diye.

---

## 7. AUTH/RLS PLAN

- **Signup:** `giris/actions.ts`'e `signUp` eklenir (Supabase `auth.signUp`, e-posta doğrulama akışıyla); yeni `/kayit` sayfası; Supabase'in standart `@supabase/ssr` confirm callback route'u eklenir. **Supabase Dashboard'da signup açılması ayrı bir ops adımıdır** — kod hazır olsa bile bu config değişmeden devreye girmez; bilinçli olarak P1-E'nin SONUNDA (P1-F provisioning hazır olduktan sonra) açılır (Risk #8).
- **profiles population:** Supabase'in standart `handle_new_user()` deseni — `auth.users` INSERT trigger'ı `profiles` satırını otomatik oluşturur. Uygulama kodu tarafında ayrı bir "lazy create" YAZILMAZ (Risk #6 — çift mekanizma race condition'ı önlenir).
- **RLS'nin koruduğu yollar:** Tüm `user_id`-scoped tablolar (F4 listesi) + yeni `profiles`/`user_topic_progress` — `withRlsDb` üzerinden gerçek `auth.uid()` enjeksiyonuyla. Bu, Server Action ve gelecekteki Route Handler'lar için **birincil** yetkilendirme katmanıdır.
- **Elevated/service-role kullanılan yollar (bilinçli, sınırlı liste):** cron (`db/client.ts`), migration/seed script'leri, `handle_new_user()` trigger'ı (Postgres `security definer` bağlamında çalışır, uygulama service-role'ü değil). **Yeni** service-role kullanan hiçbir uygulama kodu yolu bu planla eklenmiyor.
- **Application-level authorization gereken yerler:** Bu fazda YOK — rol/izin ayrımı (moderatör, admin) `KPSS_OS_Architecture_v2.0.md`'nin Faz 2 kapsamı (Gamification/Social/Moderation domain'leri). Phase 1 yalnızca "sahiplik" (`user_id = auth.uid()`) düzeyinde yetkilendirme sağlar — bu, mevcut deseni bozmadan çok-kullanıcıya doğrudan uzanır.
- **"RLS var, güvenliyiz" varsayımı yapılmıyor çünkü:** (a) `subjects`/`topics`'in read-all-authenticated politikası kasıtlı olarak geniştir — bu veri zaten herkese açık eğitim kataloğu, risk değil; (b) cron/seed/trigger'ın service-role kullandığı her yer bu dokümanda açıkça listelendi (yukarıdaki madde) — hiçbiri "arka planda sessizce" eklenmiyor; (c) signup açılınca Supabase Auth'un yerleşik rate-limit/captcha ayarlarının aktif olduğu doğrulanmalı (P1-E acceptance kriteri).

---

## 8. DOMAIN EXTRACTION PLAN

Mevcut `src/actions/*.ts` dosyalarının **hepsinde** zaten aynı iç ayrım var: `*Core(tx, userId, data)` (framework-bağımsız) + `"use server"` sarmalayıcı (Next.js-bağımlı). Bu, sıfırdan bir mimari icat etmek değil, **var olan ayrımı fiziksel dosyaya taşımak**tır.

| Bugünkü konum | Bugünkü fonksiyon | Yeni konum | Kalan (adapter) |
|---|---|---|---|
| `src/actions/study-sessions.ts` | `createStudySessionCore`, `updateStudySessionCore`, `deleteStudySessionCore` | `src/application/study-sessions.ts` | `createStudySession`, `updateStudySession`, `deleteStudySession` (Zod+auth+revalidatePath) `src/actions/study-sessions.ts`'te kalır |
| `src/actions/topics.ts` | `setTopicCompletedCore` | `src/application/topics.ts` | `setTopicCompleted` kalır |
| `src/actions/cron.ts` | `runFullNightlyClosing`, `closeYesterdayIfNeeded`, tüm `step*` fonksiyonları | `src/application/cron.ts` | Route handler zaten ince (`src/app/api/cron/nightly/route.ts`) — `src/actions/cron.ts` kalkar, route doğrudan `application/cron.ts`'i çağırır |
| `src/actions/wrong-answers.ts`, `tasks.ts`, `sr.ts`, `exams.ts`, `program.ts`, `insights.ts`, `data-export.ts`, `data-import.ts` | Aynı desen (`*Core` fonksiyonlar) | `src/application/<aynı-isim>.ts` | Aynı mekanik ayrım |

**Neden bu sıra önemli:** `*Core` fonksiyonlar bugün `"use server"` dosyalarının İÇİNDE yaşıyor — bu, Next.js build'inin onları da (istemeden) Server Action yüzeyine dahil etmesi anlamına geliyor (her `"use server"` dosyasındaki her export bir Server Action'dır). Taşıma bu yan etkiyi de ortadan kaldırır — `application/*.ts` dosyalarında `"use server"` OLMAYACAK, dolayısıyla oradaki fonksiyonlar client'tan asla doğrudan çağrılabilir Server Action olarak sızmayacak.

**Public API korunur:** `src/actions/*.ts`'i import eden hiçbir sayfa/bileşen (ör. `complete-topic-button.tsx`, `konular-client.tsx`) değişmez — dışa açık fonksiyon isimleri ve imzaları aynı kalır, yalnızca içleri `application/*`'i çağırır.

---

## 9. CRON/JOB PLAN

**Bugün:** `runFullNightlyClosing(ownerId)` zaten tek bir kullanıcı için parametrik ve doğru izole çalışıyor (F7); `closeYesterdayIfNeeded` zaten gerçek oturum sahibiyle çalışıyor (F6, değişiklik gerekmiyor).

**Değişiklik (yalnızca dış orkestrasyon, iç adımlar DEĞİŞMEZ):**

```sql
-- application/cron.ts — YENİ fonksiyon
select distinct user_id from program_days
where date = app_today() - 1 and closed_at is null
```

`program_days.closed_at` zaten idempotency anahtarı olarak var (F7 civarı) — bu sorgu, **yeni bir queue altyapısı kurmadan**, "bekleyen iş" listesini doğrudan Postgres'ten verir. Route handler bu listede döner, her `user_id` için `runFullNightlyClosing(userId)`'i **kendi try/catch'i içinde** çağırır (bugün `runStepSafely` yalnızca adım-seviyesinde izolasyon sağlıyor — F7'nin dışına, kullanıcı-seviyesinde bir izolasyon eklenmeli, aksi halde bir kullanıcının beklenmeyen hatası döngüyü durdurup diğer kullanıcıları kapatılmamış bırakabilir).

**Redis/Kafka/RabbitMQ bugün eklenmiyor çünkü:** kullanıcı sayısı küçükken (`maxDuration=60` içinde rahatça sığan onlarca kullanıcı) sıralı döngü yeterli. **Kontrollü evrim tetikleyicisi** (`KPSS_OS_Architecture_v2.0.md` Bölüm 12 ile tutarlı): aktif kullanıcı sayısı × kullanıcı-başı kapanış süresi 60 saniyeye yaklaşırsa, cron'un çalışma sıklığı artırılır (Vercel Cron dakika-seviyesinde zamanlama destekler) ve her koşu yalnızca sınırlı bir batch (`LIMIT N`, en eski `closed_at IS NULL` önce) işler — `closed_at` zaten doğal, kalıcı bir "bekleyen iş" kuyruğu olduğundan yeni altyapı gerekmez. Gerçek bir queue (Postgres-native graphile-worker/pgboss) yalnızca retry/backoff/dead-letter semantiği somut bir ihtiyaç hâline gelirse eklenir.

---

## 10. TEST PLAN

| Senaryo | Test dosyası/yaklaşımı |
|---|---|
| User A, User B'nin verisine erişemez | Yeni `src/db/__tests__/rls-isolation.test.ts` — iki `withRlsDb(userA/userB, ...)` bağlamıyla çapraz erişim denemesi, 0 satır beklenir |
| Global topic herkese görünür | `schema-integrity.test.ts`'e ek — herhangi bir authenticated RLS bağlamında `select * from topics` başarılı, `user_id` filtresi YOK |
| `subjects`/`topics`'e client-taraflı yazma reddedilir | Yeni negatif test — authenticated context'te INSERT/UPDATE denenir, RLS reddi beklenir |
| User progress izole kalır | Yeni `user_topic_progress.integration.test.ts` — mevcut `topics.integration.test.ts` deseni iki-kullanıcılı varyantla genişletilir |
| SR izolasyonu | Mevcut `sr.integration.test.ts` iki-kullanıcı fixture'ıyla genişletilir |
| Yanlış defteri izolasyonu | Mevcut `wrong-answers.integration.test.ts` aynı şekilde genişletilir |
| Plan (program/tasks) izolasyonu | Mevcut `program.integration.test.ts` aynı şekilde genişletilir |
| Eşzamanlı kullanıcılar | Yeni test — `Promise.all([withRlsDb(userA,...), withRlsDb(userB,...)])` paralel yazma, çapraz etkileşim/kilitlenme olmadığı doğrulanır |
| Cron birden fazla kullanıcıyı işler | `cron.integration.test.ts` iki-kullanıcılı fixture'la genişletilir; bir kullanıcının hatası diğerini durdurmuyor mu testi eklenir |
| Mevcut tek-kullanıcı verisinin migrasyonu | Migration A sonrası satır-sayısı eşitlik testi (Bölüm 6) — owner'ın `topics` satır sayısı = `user_topic_progress` satır sayısı |
| Regresyon | Her sprint sonunda `npm run test && npm run test:e2e` — mevcut domain testleri (net/sr/mastery/discipline/carryover/report) saf fonksiyon oldukları için bu refactor'dan etkilenmemeli; etkilenirlerse bu bir regresyon sinyalidir |
| Trigger taşıma | `db/__tests__/trg-topic-create-sr.test.ts` **ÖNCE** yeni tabloyu hedefleyecek şekilde güncellenir (kırmızı görülür), SONRA trigger migration'ı uygulanır (TDD sırası — P1-C acceptance kriteri) |

---

## 11. OBSERVABILITY PLAN (Phase 1 minimum)

| Eklenecek | Gerekçe | Eklenmeyecek (Faz 2'ye ertelenir) |
|---|---|---|
| Cron per-user loop sonunda özet log (`processed`, `failed`, `duration`) | Yeni çok-kullanıcı döngüsünün görünürlüğü — mevcut `runStepSafely`'nin adım-seviyesi loglaması kullanıcı-seviyesinde de gerekli | Merkezi hata toplama (Sentry-benzeri) — Faz 2, gerçek trafik ölçeğinde |
| Kullanıcı-seviyesi try/catch log'una `userId` eklenmesi (PII değil — sadece uuid) | Hangi kullanıcının cron adımının başarısız olduğunu ayırt etmek için zorunlu | OpenTelemetry tracing — tek deploy hedefinde, bu ölçekte henüz gereksiz |
| Migration A/B öncesi/sonrası satır-sayısı doğrulama logu | Veri kaybı olmadığının kanıtı (Bölüm 6) | Correlation ID / request ID altyapısı — Faz 2, birden fazla adapter (mobile API) geldiğinde daha değerli |

Vercel'in zaten yakaladığı `console.log`/`console.error` çıktısı bu fazda yeterlidir — yeni bir gözlemlenebilirlik servisi eklenmez.

---

## 12. RISK REGISTER

| # | Risk | Olasılık | Etki | Azaltma |
|---|---|---|---|---|
| R1 | Migration B, kod deploy'undan ÖNCE çalışırsa uygulama kırılır (kod hâlâ eski kolonları okuyor) | Orta | Yüksek | Katı sıra: Migration A → kod deploy → bake → Migration B (Bölüm 6); tek kişilik/küçük ekip deploy akışında adımlar elle, sırayla doğrulanarak yapılır |
| R2 | Trigger taşıma atlanır/yanlış sıralanır → konu tamamlamada SR maddesi otomatik açılmaz | Orta (kolay gözden kaçar) | Yüksek (çekirdek SR döngüsü sessizce bozulur) | `trg-topic-create-sr.test.ts` ÖNCE yeni tabloyu hedefleyecek şekilde güncellenip kırmızı görülür, migration ondan sonra uygulanır (Bölüm 10) |
| R3 | Cron kullanıcı sayısı arttıkça `maxDuration=60`'ı aşar | Bugün düşük, zamanla artar | Orta (gecikme — veri kaybı değil, `closeYesterdayIfNeeded` telafi zaten devrede) | Bölüm 9'daki batch/sıklık tetikleyicisi izlenir (Bölüm 11 log'larıyla) |
| R4 | Backfill script hatası mevcut owner'ın mastery/tamamlanma verisini bozar | Düşük | Yüksek (gerçek kullanıcının sınav hazırlık verisi) | Backfill tek transaction içinde + satır-sayısı assert'i (Bölüm 6); Migration B öncesi manuel `pg_dump` |
| R5 | Signup açılır açılmaz istismar (spam hesap) | Orta (herkese açık URL olursa) | Düşük-Orta (henüz ödeme/sosyal yüzey yok) | Supabase Auth'un yerleşik rate-limit/captcha ayarı doğrulanmadan signup "duyurulmaz"; P1-E acceptance kriteri |
| R6 | `profiles` satırı için hem trigger hem app-level lazy-create eklenirse ikisi çakışıp race condition üretir | Düşük (bilinçli tek mekanizma seçilirse) | Düşük | Yalnızca `handle_new_user()` trigger'ı kullanılır (Bölüm 7) |
| R7 | Domain/application taşıması (P1-A) import path'lerini kırar | Orta (çok dosya etkileniyor) | Düşük-Orta (typecheck anında yakalar, sessiz risk değil) | `npm run typecheck` her sprint sonunda zorunlu kapı; taşıma aggregate-aggregate (P1-A tek sprintte tüm dosyalar, ama commit'ler dosya-grubu bazlı) |
| R8 | Program provisioning (P1-F) signup açılışından (P1-E) sonra biterse yeni kullanıcılar boş dashboard'la karşılaşır | Orta (sıralama hatası) | Yüksek (kötü ilk izlenim, çekirdek değer önerisi çalışmaz) | P1-F, P1-E'nin signup-açma adımından ÖNCE tamamlanmış olmalı (Bölüm 13 sıralaması) |
| R9 | `stepMastery` (application/cron.ts) her kullanıcı için global kataloğun TAMAMINI (bugün 104 konu) tek tek upsert ediyor — P1-G'nin multi-user loop'uyla kullanıcı sayısı × 104 upsert ölçeği doğar | Düşük bugün (tek kullanıcı), P1-G ile kesin | Orta-Yüksek (R3'ü — maxDuration aşımı — hızlandırır; P1-C/P1-D closure-verification'ında (2026-08-16) tespit edilmiş, henüz çözülmemiş teknik borç) | P1-G başlamadan ÖNCE batch upsert veya bounded/incremental processing değerlendirilir (bkz. §0 "Kalan teknik borç") |

---

## 13. SPRINT BREAKDOWN

### P1-A — Domain/Application Extraction
- **Durum: COMPLETE** (bkz. §0 — kod incelemesiyle teyit edildi, ayrı resmi closure turu yapılmadı).
- **Amaç:** İş mantığını `"use server"` yüzeyinden ayırmak; sonraki tüm sprint'lerin üzerine kurulacağı katmanı oluşturmak.
- **Değişecek dosyalar:** Yeni `src/application/*.ts` (11 dosya, Bölüm 8 tablosu); `src/actions/*.ts` ince adapter'a indirgenir.
- **DB migration:** Yok.
- **Test:** Mevcut tüm suite değişmeden geçmeli (davranış değişmediğinin kanıtı); `*Core` fonksiyonları doğrudan import eden test dosyalarının import path'i güncellenir.
- **Acceptance:** `npm run typecheck && npm run lint && npm run test && npm run test:e2e` yeşil; manuel duman testi (login, quick log, tekrar akışı, konu tamamlama) davranış değişikliği göstermiyor.
- **Rollback:** Saf dosya taşıma — `git revert`, DB etkisi yok.

### P1-B — Global Catalog Migration A (additive)
- **Durum: COMPLETE** (bkz. §0 — migration `0016`/`0017` uygulanmış, backfill guard'ı geçmiş; ayrı resmi closure turu yapılmadı).
- **Amaç:** `user_topic_progress` tablosunu eklemek + mevcut owner verisini backfill etmek.
- **Değişecek dosyalar:** `src/db/schema/user-topic-progress.ts` (yeni), `src/db/schema/index.ts`, migration SQL.
- **DB migration:** CREATE TABLE + RLS owner_all + backfill INSERT.
- **Test:** Satır-sayısı eşitliği; yeni tabloya RLS izolasyon testi.
- **Acceptance:** Backfill doğrulandı; `topics` eski kolonları hâlâ bozulmadan duruyor (uygulama davranışı bu sprintte değişmiyor).
- **Rollback:** `DROP TABLE user_topic_progress` — mevcut davranışı etkilemez.

### P1-C — Application kodu user_topic_progress'e geçer
- **Durum: COMPLETE** (closure-verification 2026-08-16 — bkz. §0). 8/8 dosya doğrulandı, trigger migration (0018) + tüm ilgili testler yeşil, `wrong-answers`/`program`/`cron` integration testlerine cross-user izolasyon eklendi (594/594 toplam test geçti).
- **Amaç:** Okuma/yazma yollarını yeni tabloya taşımak; trigger'ı taşımak.
- **Değişecek dosyalar:** `src/application/topics.ts`, `src/application/cron.ts`, ve grep ile doğrulanan 8 UI/data dosyası (Bölüm 1, F12): `analiz/konular/data.ts`, `konular-client.tsx`, `analiz/dersler/data.ts`, `analiz/rapor/hafta/[isoHafta]/data.ts`, `analiz/konular/[id]/data.ts`, `analiz/rapor/hafta/[isoHafta]/page.tsx`, `analiz/konular/[id]/page.tsx`, `analiz/konular/[id]/complete-topic-button.tsx`.
- **DB migration:** `trg_topic_create_sr` → `user_topic_progress`'e taşınır.
- **Test:** `trg-topic-create-sr.test.ts` ÖNCE güncellenir (TDD); `topics.integration.test.ts`, `sr.integration.test.ts`, `cron.integration.test.ts` yeni şemaya göre güncellenir.
- **Acceptance:** Konu tamamlama UI'dan çalışıyor, SR maddesi otomatik açılıyor, hakimiyet cron'u doğru tabloyu güncelliyor.
- **Rollback:** Kod `git revert`; trigger için hazır DOWN script.

### P1-D — Global Catalog Migration B (destructive cleanup)
- **Durum: COMPLETE, kabul edilmiş historical deviation ile** (bkz. §0). Migration `0019`/`0020` doğru sırada (policy→kolon) uygulanmış, canlı DB'de `rls-isolation.test.ts`/`schema-integrity.test.ts` ile doğrulanmış. **Ancak** aşağıdaki "Acceptance" kriterindeki bake süresi fiilen atlanmıştır — bu, 2026-08-16'da bilinçli risk kabulü olarak kayda geçirilmiştir, migration geri alınmamış/yeniden uygulanmamıştır.
- **Amaç:** Eski kolonları/kısıtları kaldırmak, RLS'i global-okuma politikasına çevirmek.
- **Değişecek dosyalar:** `src/db/schema/subjects.ts`, `topics.ts`, migration SQL.
- **DB migration:** DROP COLUMN'lar (Bölüm 5), constraint/RLS güncellemesi.
- **Test:** `schema-integrity.test.ts` güncellenir; `subjects`/`topics`'e client-taraflı yazma reddi testi eklenir.
- **Acceptance:** P1-C'nin bake süresi (öneri: en az birkaç gün gerçek kullanım) sorunsuz; tüm suite yeşil.
- **Rollback:** DOWN migration kolonları geri ekler (yalnızca P1-D'nin kendisi için).

### P1-E — Auth: Signup + Profiles
- **Durum: NOT STARTED** (bkz. §0).
- **Amaç:** Gerçek kayıt akışı.
- **Değişecek dosyalar:** `giris/actions.ts` (+`signUp`), yeni `/kayit` sayfası + confirm callback route, `src/db/schema/profiles.ts` (yeni).
- **DB migration:** CREATE TABLE profiles + `handle_new_user()` trigger + RLS.
- **Test:** `profiles` RLS izolasyonu; e2e kayıt→doğrulama→giriş.
- **Acceptance:** Yeni hesap gerçekten kayıt olup giriş yapabiliyor; `profiles` otomatik oluşuyor. **Supabase Dashboard'da signup açma, bu sprintin SONUNDA ve yalnızca P1-F bittikten sonra yapılır (Risk R8).**
- **Rollback:** Trigger+tablo DROP; UI revert.

### P1-F — Program Provisioning at Signup
- **Durum: NOT STARTED** (bkz. §0).
- **Amaç:** Statik admin seed script'ini "yeni kullanıcı için program üret" fonksiyonuna çevirmek.
- **Değişecek dosyalar:** Yeni `src/application/program-provisioning.ts`; `giris/actions.ts` (signUp sonrası çağrı).
- **DB migration:** Yok.
- **Test:** Yeni kullanıcı için 82-gün+görev üretim testi.
- **Acceptance:** Yeni kayıtlı kullanıcı ilk girişte dolu bir dashboard görüyor.
- **Rollback:** Fonksiyon çağrısını signUp akışından çıkar.
- **Sıra notu:** P1-E'nin signup-açma adımından ÖNCE bitmiş olmalı.

### P1-G — Cron Multi-User Loop
- **Durum: NOT STARTED.**
- **Başlamadan önce ön koşul (Risk Register R9, §0):** `stepMastery`'nin kullanıcı başına tüm kataloğu (104 konu) upsert etme maliyeti, bu sprintte kullanıcı sayısıyla çarpılacak — batch upsert/bounded processing burada değerlendirilmelidir.
- **Amaç:** `OWNER_USER_ID`'yi bırakıp aktif kullanıcılar üzerinde dönmek.
- **Değişecek dosyalar:** `src/app/api/cron/nightly/route.ts`, `src/application/cron.ts` (+"pending users" sorgusu + per-user try/catch).
- **DB migration:** Yok.
- **Test:** İki-kullanıcılı `cron.integration.test.ts` genişlemesi; bir kullanıcının hatasının diğerini etkilemediği testi.
- **Acceptance:** İki test kullanıcısıyla cron koşusu ikisini de doğru kapatıyor.
- **Rollback:** Route'u tek-kullanıcı çağrısına geri al (`OWNER_USER_ID` bu sprint bitene kadar env'de kalır).
- **Sıra notu:** P1-E ile aynı anda/hemen ardından bitmeli — ikinci kullanıcı kaydolduğunda kapanmayan gün birikmesin.

---

## 14. DO NOT DO YET

| Ertelenen | Neden |
|---|---|
| NestJS/Spring ayrık servis | Bugün somut tetikleyici yok; `application/` katmanı zaten bu geçişi kod-seviyesinde mümkün kılacak şekilde tasarlandı — servis çıkarımı yalnızca gerçek bir ihtiyaç (mobile, uzun-ömürlü process) doğduğunda |
| Microservices/Kubernetes | Tek deploy hedefi (Vercel) bu ölçekte sorunsuz |
| Kafka/RabbitMQ/Redis-queue | `program_days.closed_at` zaten Postgres-native, idempotent bir bekleyen-iş listesi veriyor (Bölüm 9) — yeni altyapı somut bir retry/backoff ihtiyacı doğmadan eklenmiyor |
| Ayrı database (social/learning ayrımı) | Bu faz sosyal/oyun domain'ini içermiyor; ayrım ihtiyacı yok |
| Premature Redis (cache/rate-limit) | Supabase Auth'un yerleşik rate-limiti signup-açma riskini bugün karşılıyor (R5); somut bir cache/hot-path tetikleyicisi yok |

---

## 15. FIRST IMPLEMENTATION SPRINT

**İlk kodlanması gereken sprint: P1-A — Domain/Application Extraction.**

Gerekçe: Sıfır şema riski, sıfır veri riski, saf mekanik taşıma (`git revert` ile anında geri alınabilir), ve Bölüm 13'teki P1-C/P1-F/P1-G dahil sonraki her sprint'in üzerine inşa edeceği `src/application/` katmanını kurar. Ayrıca bu görevin asıl talep edilen hedeflerinden birini (business logic'i Next.js framework'ünden ayırmak) hiçbir şemaya/kullanıcı verisine dokunmadan, izole biçimde doğrular — bir sonraki sprinte (P1-B, şema değişikliği) geçmeden önce yaklaşımın doğruluğunu kanıtlamış olursuz.

**Güncel durum (2026-08-16, bkz. §0):** P1-A → P1-D tamamlandı. Sıradaki henüz başlanmamış sprint P1-E — Auth: Signup + Profiles'tır; bu sprint için de henüz uygulamaya başlanmadı, onay bekleniyor.
