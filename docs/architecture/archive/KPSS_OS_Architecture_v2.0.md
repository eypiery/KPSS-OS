> **⚠️ ARCHIVED — SUPERSEDED BY [`../PLATFORM_ARCHITECTURE.md`](../PLATFORM_ARCHITECTURE.md).**
> This document is retained for historical reference only. It reflects the
> single-product (KPSS-only) framing and the *rejection of Spring/Java* as a
> backend runtime — both of which are **no longer the platform direction**.
> Where anything in this file conflicts with `PLATFORM_ARCHITECTURE.md`,
> `PLATFORM_ARCHITECTURE.md` wins. Do not use this document to guide new work.
> The KPSS *domain model* content (net, mastery, discipline, SR ladder, carryover,
> insight rules) remains a valid historical source, as does the bounded-context
> catalogue — but not the product scope or the runtime decisions.

# KPSS OS — Architecture v2.0 (Multi-User Platform Pivot)

| Alan | Bilgi |
|---|---|
| **Proje** | KPSS-OS — uzun vadeli, ticari olabilecek, çok kullanıcılı öğrenme platformu |
| **Sürüm** | v2.0 — Platform Pivotu (v1.0'ı geçersiz kılar) |
| **Tarih** | 16 Ağustos 2026 |
| **Durum** | Canonical mimari doküman — kod değişikliği bu dokümanla başlamaz, ADR onayından sonra Faz 1 ile başlar |
| **Kapsam** | Mimari karar, teknoloji seçimi, domain sınırları, evrim/migration planı. **Bu dokümanla birlikte üretim kodu değiştirilmemiştir.** |
| **Önceki doküman** | `KPSS_OS_Architecture_Final_v1.0.md` — **SUPERSEDED**, yalnızca tarihsel referans |

---

## 0. Pivot Bildirimi

`KPSS_OS_Architecture_Final_v1.0.md` (5 Temmuz 2026) şu varsayımlar üzerine kuruluydu: tek kullanıcı, kayıt kapalı, KPSS 2026'ya kadar geçerli kişisel araç, Vercel Hobby + Supabase Free, gamification/leaderboard/social kapsam dışı. Bu varsayımlar **artık geçersizdir**. KPSS-OS bundan böyle:

- **çok kullanıcılı**, kayıt açık, uzun ömürlü (5-10 yıl) bir platform,
- **learning + AI + games + social + gamification** olmak üzere beş ana sistemi içeren,
- bugün küçük ama **büyümeyi mimari düzeyde engellemeyen**,

bir ürün olarak tasarlanır. v1'in KPSS domain modeli (net, hakimiyet, disiplin, SR merdiveni, devir, insight motoru — Bölüm 3, 6.7, 22 orada) **iş mantığı olarak geçerliliğini korur**; geçersiz olan yalnızca "tek kullanıcı" ürün/altyapı çerçevesidir. Bu doküman o çerçeveyi değiştirir; KPSS domain kurallarını tekrar tanımlamaz.

---

## 1. Mevcut Mimarinin (v1) Yeni Vizyona Göre Sorunları

Repo incelemesi (schema, RLS client, auth actions, cron) sonucunda:

| # | Sorun | Kanıt | Ciddiyet |
|---|---|---|---|
| P1 | Kayıt kapalı, tek hesap elle açılıyor | `src/app/(auth)/giris/actions.ts` — yalnızca `signIn`/`signOut`, `signUp` kasıtlı yok | Engelleyici — Faz 1'de çözülür |
| P2 | Nightly cron tek kullanıcıya (`env.OWNER_USER_ID`) yazıyor | `KPSS_OS_Architecture_Final_v1.0.md` §8.3, §21.1 (RT2-07) | Engelleyici — cron tüm kullanıcılar üzerinde iterasyona dönüşmeli |
| P3 | `subjects`/`topics` kullanıcı başına **kopyalanan** satırlar; `mastery_score` doğrudan `topics` üzerinde | v1 §10.2, §10.3 | **Yapısal** — bkz. Bölüm 6, veri sahipliği |
| P4 | Gamification/social/leaderboard "reddedilen özellik" olarak dokümante | v1 §4 | Doküman güncelliği — bu dokümanla çözülür |
| P5 | Barındırma Vercel Hobby + Supabase Free varsayımı | v1 §1.5 (V8) | Ölçek planı bu dokümanda ayrı ele alınır (Bölüm 12) |
| P6 | RLS deseni (`withRlsDb`, `set_config('request.jwt.claims', ...)`) | `src/db/rls-client.ts` | **Sorun değil — güçlü yön.** Zaten `auth.uid()`'i per-request enjekte ediyor; çok kullanıcıya yapısal değişiklik gerektirmeden uzanıyor |
| P7 | `domain/` katmanı framework-free, saf fonksiyon | `src/domain/*.ts`, v1 §19 | **Sorun değil — güçlü yön.** Gelecekteki servis çıkarımı için hazır zemin |

P6 ve P7 kritik: mevcut mimarinin **büyük kısmı yeniden yazılmaya değil, genişletilmeye** ihtiyaç duyuyor. Bu, aşağıdaki "büyük yeniden yazım yok" kararının teknik gerekçesidir.

---

## 2. Üç Aday Mimari

Değerlendirmeden önce elenenler: **(D) Next→Nest→Spring** iki backend'in dezavantajlarını toplar, hiçbirinin faydasını tam almaz — elendi. **(E) Go-genel-backend**: Go'nun asıl gücü yüksek-eşzamanlılık/düşük-gecikme niş servislerinde (feed fan-out, realtime hub) — genel CRUD domain'de TS'in geliştirici hızını ve tip paylaşımını telafi etmiyor; **niş bir gelecekteki servis adayı olarak Bölüm 5'te tutuluyor**, "tüm backend" adayı olarak elendi.

### Aday A — Next.js-only TypeScript Modüler Monolit (monorepo'ya hazır)

Domain kodu (`packages/domain-*`) framework'süz kalır; Next.js bugün tek deploy edilen tüketicisidir; gelecekte aynı paketleri başka process'ler (realtime, AI worker) de tüketir.

| Kriter | Değerlendirme |
|---|---|
| Avantaj | Tek dil/tip sistemi (uçtan uca TS), sıfır contract-drift riski, mevcut kodun **tamamı** korunur, RLS gerçek güvenlik katmanı olarak kalır (aşağıya bkz.), küçük ekip için en düşük bilişsel yük |
| Dezavantaj | Node'un event loop'u sürekli senkron CPU-ağır işte darboğaz olabilir (ama bu işler zaten worker'a taşınacak — Bölüm 5) |
| Operasyonel maliyet | En düşük — tek deploy hedefi (Vercel), tek CI, tek gözlemlenebilirlik yığını |
| Geliştirici maliyeti | En düşük — mevcut ekip zaten bu dilde üretken |
| Ölçekleme | Node yatay ölçeklenir (stateless serverless function); I/O-bound domain (learning/assessment/social CRUD, AI orkestrasyon, gamification) için kanıtlı (PayPal'ın Java→Node geçişinde web katmanında 2x throughput raporu, tam bu iş yükü profili için) |
| Failure isolation | Modül sınırları (lint/dependency-cruiser ile zorlanan) + Bölüm 9'daki circuit breaker/queue desenleriyle sağlanır; runtime bunu otomatik vermez, disiplin ister |
| Uzun vadeli maintainability | Yüksek — tek ekosistem, AI coding agent'ları (bu projenin gerçek geliştirme yöntemi) TS'te tüm yığını tek bağlamda okuyup değiştirebilir |

### Aday B — Next.js → Ayrık NestJS Backend (gün 1'den itibaren)

| Kriter | Değerlendirme |
|---|---|
| Avantaj | Domain'in Next.js'in deploy yaşam döngüsünden bağımsızlığı gün 1'den var; DI/modül disiplinini framework zorlar |
| Dezavantaj | Bugün somut bir tetikleyici yok (mobile yok, uzun-ömürlü process ihtiyacı yok); iki deploy hedefi, iki CI, contract senkronizasyonu (OpenAPI/tRPC) gün 1'den yük; Next.js hâlâ TS olduğundan Aday C'nin acı verdiği tip-paylaşım kaybı yaşanmaz ama **gereksiz erken ayrışma** maliyeti var |
| Operasyonel maliyet | Orta — ikinci Node servisi, kendi container/scale politikası |
| Geliştirici maliyeti | Orta — aynı dil ama iki codebase, iki deploy pipeline |
| Ölçekleme | Next.js ile eşdeğer (ikisi de Node) |
| Failure isolation | Next.js çökse bile backend ayakta kalır — ama bugünkü tehdit modelinde bu izolasyonun bedelini karşılayacak somut bir risk yok |
| Uzun vadeli maintainability | İyi, ama bugün ödenmesi gereksiz bir erken karmaşıklık vergisi |

### Aday C — Next.js → Spring Boot Modüler Monolit

| Kriter | Değerlendirme |
|---|---|
| Avantaj | Enterprise transaction/DI olgunluğu, büyük Java-yetenekli takım varsayımında güçlü |
| Dezavantaj | **İkinci dil/runtime** (JVM), tip paylaşımı sıfır (OpenAPI codegen + drift riski), ekip bu dilde bugün yok, domain (CRUD + zamanlama + skorlama) Spring'in ağırlığını gerektirmiyor. Yeni vizyonun en gerçek-zamanlı parçaları (social feed, DM, presence, multiplayer/live quiz) tam olarak Spring'in **zayıf olduğu** iş yükü profili — binlerce eşzamanlı bağlantı, thread-per-request/servlet modeliyle JVM GC duraklamalarına daha duyarlı; Node/Go bu niş için tarihsel olarak daha güçlü |
| Operasyonel maliyet | En yüksek — JVM container, ayrı build/deploy, ayrı tuning |
| Geliştirici maliyeti | En yüksek — her feature (learning, gamification, social) iki dil arasında context-switch |
| Ölçekleme | 100K kullanıcıda darboğaz dil değil DB'dir (bağlantı havuzu, index, N+1) — Spring bunu otomatik çözmez; Hibernate N+1 gerçek dünyada yaygın bir tuzak |
| Failure isolation | Next.js ile eşdeğer sağlanabilir ama JVM'in kendi ayrı hata/gözlemlenebilirlik yüzeyi eklenir |
| Uzun vadeli maintainability | Java-yetenekli özel bir backend takımı işe alınırsa güçlü; bugünkü tek/küçük TS-native ekip için zayıf |

### Karar

**Aday A — Next.js-only TypeScript Modüler Monolit, monorepo'ya evrilecek şekilde.** Aday B'nin öngördüğü ayrışma **gerçekleşecek** ama bugün değil — Bölüm 5'teki somut tetikleyicilerde, ve o zaman bile hedef runtime yine Node/TS'tir (gerekirse niş bir servis için Go). Aday C tüm kriterlerde kaybetti; Java/Spring bu proje için hiçbir aşamada önerilmiyor.

---

## 3. FINAL TARGET ARCHITECTURE

```
                              ┌─────────────── CLIENTS ───────────────┐
                              │  Web (Next.js)      Mobile (gelecek)  │
                              └───────────────┬────────────────────────┘
                                              │
                    ┌─────────────────────────┼─────────────────────────────┐
                    │              apps/web (Vercel, Next.js 15)            │
                    │  RSC okuma · Server Actions (web mutasyon)            │
                    │  app/api/v1/* Route Handlers (mobile/harici API)      │
                    │  AI interactive: browser ↔ burada ↔ LLM (stream)      │
                    └───────┬───────────────────────────┬────────────────────┘
                            │ import (aynı repo)         │ HTTP/queue (Faz 3+)
              ┌─────────────▼─────────────┐   ┌──────────▼───────────────┐
              │   packages/domain-*        │   │  apps/realtime (Faz 3+)  │
              │   Learning · Assessment    │   │  apps/ai-worker (Faz 2+) │
              │   Identity · Gamification  │   │  (Node/TS; Go yalnızca   │
              │   Social · Moderation      │   │   somut gecikme/eşzamanlı│
              │   AI-orkestrasyon          │   │   bağlantı tetikleyicisi │
              │   packages/contracts (Zod) │   │   ile)                  │
              └─────────────┬──────────────┘   └──────────┬───────────────┘
                            │                              │
                    ┌───────▼──────────────────────────────▼───────┐
                    │        SUPABASE POSTGRES (RLS açık)           │
                    │  Supabase Auth · Supavisor pooling            │
                    │  Supabase Realtime (Faz 2 realtime çözümü)    │
                    │  Supabase Storage (medya)                     │
                    └───────┬─────────────────────┬──────────────────┘
                            │                      │
                 ┌──────────▼─────────┐  ┌─────────▼──────────────┐
                 │ Redis (Faz 3+,     │  │ Queue (Faz 2: Postgres- │
                 │ tetikleyiciyle:    │  │ native graphile-worker/ │
                 │ cache/rate-limit/  │  │ pgboss; Faz 3+: Redis+  │
                 │ hot-feed)          │  │ BullMQ tetikleyiciyle)  │
                 └────────────────────┘  └────────────┬──────────────┘
                                                        │
                                          ┌─────────────▼──────────────┐
                                          │  AI Providers (soyutlama   │
                                          │  katmanı: timeout, retry,  │
                                          │  circuit breaker, fallback)│
                                          └─────────────────────────────┘

  Yatay: Observability (OTel + structured log + correlation ID) her kutuya bağlı.
  Yedekleme: GitHub Actions nightly pg_dump — v1'den değişmeden korunur.
```

---

## 4. CURRENT ARCHITECTURE (bugün, değiştirilmedi)

```
┌────────────────────────── VERCEL (Next.js 15, App Router) ─────────────────┐
│  RSC okuma ──► Drizzle (rls-client.ts, per-request auth.uid() enjeksiyonu) │
│  Server Actions (Zod) ──► domain/*.ts (saf fonksiyon) ──► Drizzle tx       │
│  /api/cron/nightly ──► db/client.ts (service-role, OWNER_USER_ID sabit)   │
└──────────────────────────────┬──────────────────────────────────────────────┘
                               ▼
┌────────────────────────── SUPABASE (Free/Pro) ─────────────────────────────┐
│  PostgreSQL (RLS: owner_all, user_id = auth.uid()) · Auth (signup kapalı)  │
└──────────────────────────────┬──────────────────────────────────────────────┘
                               ▼
┌──────────────────── GITHUB ACTIONS (yedek + canlı tutma) ──────────────────┐
│  Nightly pg_dump + Storage senkron + DB ping                                │
└──────────────────────────────────────────────────────────────────────────────┘
```

Bu, Bölüm 3'ün **Faz 0 hâli**dir — RLS ve domain katmanı zaten hedef mimariyle uyumlu; eksik olan çok-kullanıcı ürün katmanı ve henüz var olmayan AI/social/gamification/games domain'leridir.

---

## 5. EVOLUTION ROADMAP

| Faz | Kapsam | Somut çıktı |
|---|---|---|
| **Faz 0 (bu doküman)** | Mimari karar, ADR, dokümantasyon | Kod değişikliği yok |
| **Faz 1 — Çok-kullanıcı temeli** | Signup açma, cron'u tüm kullanıcılar üzerinde iterasyona çevirme, `subjects`/`topics`'i global referans tablosuna taşıma + `user_topic_mastery` junction tablosu (Bölüm 1 P3), `profiles` (Identity), `packages/` klasör sınırlarını `src/` içinde (henüz gerçek workspace değil) kurma | İlk gerçek çok-kullanıcı sürüm |
| **Faz 2 — Platform genişliği** | Gamification (XP/streak/achievement — mevcut `insights` motorunun dedupe-key/rule-key deseni event-driven gamification için doğrudan örnek alınabilir), Notification (async job), AI Platform v1 (interactive stream + Postgres-native queue ile arka plan job), Social v1 (profile/post/follow/pull-feed + **gün 1'den** block/mute/report/rate-limit) | Öğrenme + oyunlaşma + temel sosyal + AI tutor canlı |
| **Faz 3 — Ölçek-hazırlığı, realtime, games** | Supabase Realtime → gerekirse ayrı realtime servisi (Bölüm 8 tetikleyicisi), Redis (Bölüm 10 tetikleyicisi), feed fan-out hibridi (Bölüm 7 tetikleyicisi), games domain + server-authoritative skor | Gerçek-zamanlı özellikler, ilk servis çıkarımı |
| **Scale Phase (tetikleyici bazlı, takvimsiz)** | Read replica, dedicated search, çoklu-bölge değerlendirmesi, ek servis çıkarımı | Yalnızca Bölüm 12'deki metrik tetiklendiğinde |

---

## 6. TECHNOLOGY DECISIONS

```
WEB:                 Next.js 15 (App Router), React 19, TypeScript — değişmedi
MOBILE (gelecek):    Belirsiz (React Native ise tRPC uzanır; native ise REST+OpenAPI —
                      Bölüm 9 "API Contract" bkz.). Bugün karar kilitlenmiyor.
CORE BACKEND:        Next.js kendi Node runtime'ı (Server Actions + Route Handlers);
                      Faz 3+'ta somut tetikleyicide ayrık Node/TS servisleri
LANGUAGE:            TypeScript uçtan uca. İkinci dil yok (Java/Python/Go bugün yok;
                      Go yalnızca Bölüm 5 tetikleyicisiyle niş bir gelecekteki servis)
ARCHITECTURE STYLE:  Modüler monolit → monorepo → tetikleyici bazlı servis çıkarımı
DATABASE:            Supabase PostgreSQL (tek DB; Bölüm 7'de social/learning ayrımı)
AUTH:                Supabase Auth (signup açılır — Faz 1); JWT + RLS
STORAGE:             Supabase Storage (medya) — mevcut wrong-answer-photos deseni genişler
REALTIME:            Supabase Realtime (Faz 2) → ayrık servis yalnızca Bölüm 8 tetikleyicisiyle
CACHE:               Yok (Faz 0-2) → Redis yalnızca Bölüm 10 tetikleyicisiyle
QUEUE:                Postgres-native (graphile-worker/pgboss, Faz 2) → Redis+BullMQ
                      yalnızca Bölüm 11 tetikleyicisiyle
BACKGROUND WORKERS:  Vercel scheduled function/cron (Faz 0-1) → dedicated worker
                      process apps/ai-worker (Faz 2+)
AI:                  Provider-agnostic soyutlama katmanı (Bölüm 9), interaktif=stream
                      doğrudan Next.js'ten; sistem-etkileyen=queue→worker→validate→persist
SEARCH:              Postgres full-text search (Faz 0-2) → Meilisearch/Typesense
                      yalnızca Bölüm 12 tetikleyicisiyle
OBSERVABILITY:       OpenTelemetry + structured log + correlation ID — Faz 1'den itibaren
                      (sonradan eklemek çok daha pahalı)
DEPLOYMENT:          Vercel (Faz 0-3) — Bölüm 13
```

---

## 7. DOMAIN BOUNDARIES

| Domain | Sahip olduğu veri/tablo | Asla yapmadığı | Kod konumu (hedef) |
|---|---|---|---|
| **Learning** | `subjects`(global), `topics`(global), `study_sessions`, `program_days`, `tasks`, `sr_items`, `sr_reviews`, `wrong_answers`, `user_topic_mastery` | Auth kararı vermez, ödeme mantığı içermez | `packages/domain-learning` |
| **Assessment** | `exams`, `exam_subject_results`, `exam_topic_results` | Mastery hesabını tekrar üretmez — Learning'i çağırır | `packages/domain-assessment` |
| **Identity** | `profiles`, oturum-ilişkili tercihler | Diğer domain'lerin iş kuralını taşımaz | `packages/domain-identity` |
| **Gamification** | `xp_events`, `achievements`, `streaks`, `leaderboard_entries` | Ham öğrenme olayını **üretmez**, yalnızca dinler (event-driven — Learning/Assessment'tan gelen olaylara tepki verir) | `packages/domain-gamification` |
| **AI** | `ai_jobs`, sonuç/log tabloları | Core learning/assessment/gamification state'ini **doğrudan** mutasyona uğratmaz — her zaman domain servisinin validation'ından geçer | `packages/domain-ai` (Knowledge Engine içerik-üretim governance'ıyla koordineli — Bölüm 15 invariant 1) |
| **Social** | `posts`, `comments`, `reactions`, `follows`, `bookmarks`, `hashtags`, `mentions`, `media` | Learning/Assessment tablolarına yazmaz | `packages/domain-social` |
| **Messaging** | `conversations`, `messages` | Realtime dağıtımın kendisini değil, kalıcılığı sahiplenir | `packages/domain-messaging` |
| **Moderation** | `reports`, `blocks`, `mutes`, `suspensions`, `moderation_actions` | Yalnızca Social/Messaging üzerinde çalışır; Learning'e dokunmaz | `packages/domain-moderation` |
| **Notification** | `notifications`, `notification_preferences` | Kaynak domain'in verisini kopyalamaz, referans tutar | `packages/domain-notification` |
| **Analytics** | Türetilmiş görünümler/materialized view'lar (v1'deki "Raporlar" deseninin devamı) | Hiçbir tabloya **yazan** olay üretmez, yalnızca okur | `packages/domain-analytics` |
| **Billing** | `subscriptions`, `entitlements`, `payment_events` (webhook-kaynaklı) | Diğer domain'lerin state'ini asla doğrudan değiştirmez; yalnızca `entitlement` yayınlar | `packages/domain-billing` |
| **Game** | `game_sessions`, `game_scores`, `matchmaking` (gelecek) | Client-gönderimli skoru **asla** doğrudan kabul etmez — sunucu-taraflı yeniden hesaplama zorunlu | `packages/domain-game` |

**Not (Knowledge Engine ile ilişki):** `docs/knowledge-engine/` altındaki içerik-üretim governance mimarisi (Author/Reviewer/AI Agent rolleri, RFC/ADR süreci) bu dokümanın kapsamı **dışındadır** — o, öğrenme *içeriğinin* nasıl üretildiğini yönetir; bu doküman, öğrenme *platformunun* nasıl çalıştığını yönetir. İkisi ayrı bounded context'tir; Knowledge Engine'in ürettiği yayınlanmış içerik, Learning domain'i tarafından salt-okunur tüketilir.

---

## 8. DATABASE OWNERSHIP

- **Core mutation sahibi:** Her domain yalnızca kendi tablolarına yazar (yukarıdaki tablo). Next.js Server Actions bugünkü gibi domain fonksiyonlarını çağırır; Route Handlers (mobile/harici API) aynı domain fonksiyonlarını çağırır — **iki farklı iş mantığı yolu yoktur.**
- **Next.js doğrudan core mutation yapmalı mı?** Evet — çünkü domain katmanı Next.js'in kendi runtime'ında yaşıyor (Aday A). Bu, Aday C'de kaçınılmaz olan "service-role bağlantısı RLS'yi bypass eder" sorununu **yaşamaz**: her mutasyon `withRlsDb(authenticatedUserId, ...)` üzerinden gerçek kullanıcının `auth.uid()`'iyle akar, RLS gerçek bir savunma katmanı olarak kalır (v1'in tasarladığı desen, çok-kullanıcıda da aynen geçerli — yalnızca `authenticatedUserId` artık sabit owner değil, gerçek oturum sahibi).
- **Service-role ne zaman kullanılır?** Yalnızca (a) cron/migration/seed (bugünkü gibi) ve (b) Faz 2+'ta çıkarılacak `apps/ai-worker`/`apps/realtime` gibi kullanıcı-oturumu bağlamı olmayan process'ler — ve onlar da **yalnızca kendi domain'lerinin tablolarına** en-az-yetki (least-privilege) bir Postgres rolüyle yazar, blanket bypass-all rolüyle değil.
- **Social ve Learning aynı DB'de mi başlamalı?** Evet. Ayrı DB, distributed transaction / cross-DB join sorunu doğurur (kullanıcı sildiğinde her iki DB'de temizlik gerekir). DB ayrımı yalnızca Bölüm 12'deki somut ölçek tetikleyicisinde değerlendirilir.
- **Mobile geldiğinde erişim nasıl değişir?** Mobile, Next.js'i proxy olarak kullanmaz; `app/api/v1/*` Route Handlers'ı (aynı domain fonksiyonlarını çağıran ince bir katman) doğrudan çağırır. Domain kodu zaten framework-free olduğundan bu, yeni bir "backend" değil, mevcut domain paketlerine ikinci bir giriş kapısıdır.

---

## 9. AI ARCHITECTURE

```
İnteraktif (öğretmen sohbeti, açıklama):
  browser → Next.js route handler → LLM provider → token stream → browser
  (senkron, kullanıcı bekliyor; timeout kısa, fallback: "şu an yanıt veremiyorum")

Arka plan (soru üretimi, quiz üretimi, zorluk tahmini, embedding):
  request → ai_jobs INSERT (queue) → apps/ai-worker → provider soyutlama →
    → domain validation (guardrail: Knowledge Engine AI Authoring Contract'ıyla
       aynı ilke — AI çıktısı asla doğrudan persist edilmez) → persistence
```

**Provider soyutlama katmanı (gün 1'den, ölçekten bağımsız — bu bir feature-tetiklemeli gereksinim):** tek bir `AIProvider` arayüzü; timeout + retry (exponential backoff) + circuit breaker (provider ardışık N hata verirse devre açılır) + fallback provider/model + kullanıcı/tier bazlı token bütçesi + maliyet loglama. **Gerekçe:** "AI sağlayıcısı çökerse tüm sistem çökmemeli" NFR'si (Bölüm 11) burada uygulanır — AI tutor **her zaman** ayrı bir çağrı yolu üzerinden gider, hiçbir core mutation transaction'ı AI çağrısını bekleyerek açık kalmaz.

---

## 10. BACKGROUND JOBS

| İş | Cron mu, queue mu? | Gerekçe |
|---|---|---|
| SR kuyruğu önceliklendirme, günlük metrik snapshot, hakimiyet hesabı | **Cron** (mevcut nightly deseni genişler — artık tüm kullanıcılar üzerinde iterasyon) | Zaman-tetiklemeli, kullanıcı sayısından bağımsız tekil çalışma |
| AI soru/quiz üretimi, embedding üretimi | **Queue** (Faz 2: Postgres-native graphile-worker/pgboss) | Değişken hacim, retry/backoff/dead-letter gerektirir — cron'un yapmadığı şey |
| Leaderboard güncelleme, XP olay işleme | **Queue** (event-driven, gamification domain'i learning/assessment olaylarını dinler) | Gerçek zamana yakın ama senkron kritik yolda olmamalı |
| Moderasyon (spam/kötüye kullanım tespiti) | **Queue** | Gecikmeye toleranslı, retry gerektirir |
| Email/push bildirim | **Queue** | Dış servis çağrısı — senkron yoldan çıkarılmalı |

**Cron/Queue sınırı:** Cron = "belirli saatte, tek seferlik toplu iş." Queue = "olay tetikledi, ayrı ayrı işlenmeli, retry/backoff gerekiyor." Redis+BullMQ/Kafka/RabbitMQ **bugün gereksiz** — Postgres-native queue, bu domain'in (eğitim platformu, yüksek-frekanslı finansal/IoT event akışı değil) iş hacminde rahatça yeterlidir; Bölüm 11'deki tetikleyici olmadan eklenmez.

---

## 11. FAILURE BOUNDARIES

| Bileşen düşerse | Etkilenmeyen | Etkilenen (degrade) |
|---|---|---|
| **AI sağlayıcısı** | Learning notes, exams, core görev akışı | AI tutor "şu an kullanılamıyor" gösterir |
| **Social** | Study engine, dashboard, program | Feed/post/DM görünmez |
| **Realtime (Supabase Realtime / ayrık servis)** | Mesajlar kalıcı olarak yazılır (DB'ye direkt) | Anlık teslimat yok; sayfa yenilenince görünür |
| **Analytics** | Study activity akışı | Dashboard grafikleri gecikmeli/eski veri gösterir |
| **Queue** | Senkron kritik yol (login, quick log, tekrar akışı) — **hiçbiri queue'ya bağımlı değil** | Async işler (AI üretim, bildirim) birikir, queue dönünce işlenir |
| **Notification** | Core öğrenme akışı | Bildirim gecikir/kaybolmaz (kalıcı `notifications` tablosu, en-az-bir-kez teslim) |
| **Leaderboard/Gamification** | Login, learning, assessment | XP/rozet güncellemesi gecikir |

**Tasarım kuralı:** Kritik senkron yol (login → dashboard → quick log → tekrar akışı) **hiçbir zaman** AI, social, realtime, queue veya analytics'e bağımlı olarak yazılmaz. Bu domain'ler yalnızca **okuma zamanında** dashboard'u zenginleştirir (varsa göster, yoksa atla) — asla kritik yolu bloklamaz.

---

## 12. SCALE TRIGGERS

```
WHEN sürekli DB bağlantı hatası / Supavisor pool doluluğu %70'i aşarsa
  → transaction-mode pooling konfigürasyonunu doğrula/sıkılaştır (muhtemelen 10K
    kullanıcıdan çok önce, serverless function×connection çarpımı yüzünden)

WHEN dashboard/feed p95 gecikmesi ~300-500ms'yi DB yükünden aşarsa
  → OLTP yazma yolundan ayrı read replica (raporlama/analytics sorguları oraya)

WHEN feed ana-sayfa sorgusu p95 ~200ms'yi aşarsa (kabaca: toplam post > birkaç
  milyon VEYA ortalama takip-sayısı > ~500)
  → pull-based fan-out'tan hibrit (yazma-zamanlı fan-out normal kullanıcı,
    okuma-zamanlı celebrity/yüksek-takipçi) + Redis feed cache'e geç

WHEN arka plan job hacmi cron'un rahat kaldırdığı seviyeyi aşarsa (günde
  birkaç yüz AI job VEYA retry/backoff/dead-letter gerçek ihtiyaç hâline gelirse)
  → Postgres-native queue (graphile-worker/pgboss); saniye-altı dispatch
    gerekiyorsa (job hacmi günlük binlerle ölçülüyorsa) Redis+BullMQ'ya geç

WHEN herhangi bir realtime özellik (DM/presence/live-quiz) inşa edilirse
  → Bu bir ölçek tetikleyicisi değil, **özellik tetikleyicisi**: Vercel
    serverless uzun-ömürlü WS bağlantısını desteklemez. Gün 1: Supabase
    Realtime. Ayrık servis yalnızca Supabase Realtime'ın karşılamadığı
    somut bir gecikme/model ihtiyacı çıkarsa (Bölüm 8)

WHEN AI tutor kullanıcıya açılırsa (ölçekten bağımsız, gün 1)
  → provider soyutlama + circuit breaker + fallback zorunlu (Bölüm 9)

WHEN kayıtlı kullanıcı ~10-50K'yı VE Postgres CPU/IO sürekli analytics
  sorgularından doygunsa
  → analytics iş yükünü ayır (materialized view async refresh / read replica)

WHEN aranabilir içerik hacmi ~1-5M satırı VEYA arama p95 ~200ms'yi aşarsa
  → Postgres FTS'ten Meilisearch/Typesense'e geç

WHEN bir iş yükünün (AI worker, realtime) ölçekleme profili web app'ten
  belirgin ayrışırsa (farklı timeout, farklı eşzamanlılık ihtiyacı)
  → monorepo içinde ayrı deploy edilebilir app'e çıkar (bu genel "servis
    çıkarımı" tetikleyicisidir — Bölüm 2'nin Aday A → gelecekteki Aday B
    geçişinin somut anı)

WHEN gerçek 1M+ DAU veya çoklu-bölge ihtiyacı doğarsa
  → Supabase'in yönetilen Postgres tavanını ve çoklu-bölge stratejisini
    o an yeniden değerlendir. **Bugün tasarlanmaz, ertelenir.**
```

---

## 13. SECURITY MODEL

| Katman | Önlem |
|---|---|
| Authentication | Supabase Auth, signup açık (Faz 1), e-posta doğrulama, güçlü parola politikası, httpOnly/secure cookie |
| Authorization | RLS birincil (her tablo `user_id`/sahiplik bazlı politika); rol-bazlı yetki (moderasyon, admin) ayrı `roles`/`permissions` tablosuyla — Knowledge Engine'in "role-to-identity binding" ihtiyacıyla aynı desen paylaşılabilir |
| RLS | Her yeni tabloda açık; Social/Messaging'de "sahiplik" kavramı genişler (post sahibi + engellenen kullanıcı görünmez kuralı RLS politikasına gömülür, uygulama koduna değil) |
| Rate limiting | Next.js middleware/edge'de IP-bazlı temel throttle; iş-kuralı bazlı limit (günlük AI üretim kotası, DM gönderim hızı) domain katmanında |
| Abuse/bot/spam | Moderation domain'i + rate limit + (Faz 3+) anomali tespiti |
| CSRF/XSS | Next.js Server Actions'ın yerleşik CSRF koruması + Zod input validation (mevcut desen) + React'in varsayılan XSS koruması; kullanıcı-üretimi içerik (post, yorum) render'ında sanitization zorunlu |
| SQL injection | Drizzle parametrik sorgu (mevcut desen) — ham SQL string concat yasak |
| SSRF | Medya/webhook URL'leri asla sunucu tarafından doğrudan fetch edilmez; allowlist + doğrulama |
| Upload/medya güvenliği | MIME/boyut kısıtı (mevcut foto deseni genişler), Supabase Storage private bucket + signed URL, virüs/malware taraması (Faz 2+, gerçek medya paylaşımı açıldığında) |
| Webhook doğrulama | Ödeme/AI provider webhook'ları imza doğrulamasıyla kabul edilir |
| Ödeme güvenliği | Kart verisi asla kendi DB'mizde tutulmaz — Stripe benzeri PCI-uyumlu sağlayıcı; yalnızca `entitlement`/`subscription` durumu saklanır |
| Account takeover | Oturum sabitleme koruması (Supabase Auth yerleşik), şüpheli giriş bildirimi (Faz 2+) |
| Audit logs | Moderasyon aksiyonları ve billing olayları append-only log (v1'in `program_days.edited_at` deseninin genişlemiş hâli — ağır enterprise audit trail değil, hafif ama yeterli) |
| Moderation tooling | Report/block/mute/suspend gün 1'den Social ile birlikte inşa edilir — sonradan eklenmez |

---

## 14. OBSERVABILITY MODEL

- **Structured logging + correlation ID:** Her request/job bir correlation ID taşır; Server Action → domain → DB zincirinde loglanır. Faz 1'den itibaren (sonradan eklemek retro-fit maliyeti çok yüksek).
- **Tracing:** OpenTelemetry — Next.js request'ten domain fonksiyon çağrısına, DB sorgusuna kadar.
- **Metrics:** DB (bağlantı havuzu doluluğu, sorgu gecikmesi), queue (derinlik, işlem süresi), AI (gecikme, maliyet, hata oranı provider bazında).
- **Error tracking:** Merkezi hata toplama (ör. Sentry-benzeri) — kullanıcı şikayet etmeden sorunu görme hedefi burada karşılanır.
- **SLO/SLA (ilk hedefler):** Kritik yol (login, quick log, dashboard) p95 < 500ms, aylık uptime hedefi %99.5; AI tutor p95 ilk token < 2sn.
- **Alerting:** Queue derinliği eşik aşımı, AI hata oranı eşik aşımı, DB bağlantı doygunluğu — Bölüm 12 tetikleyicileriyle doğrudan bağlı.

---

## 15. TEST / LOAD STRATEGY

| Katman | Araç | Kapsam |
|---|---|---|
| Unit | Vitest | Domain fonksiyonları (mevcut desen — net, sr, mastery, discipline korunur; yeni domain'ler aynı standartta) |
| Integration | Vitest + gerçek test Postgres (mevcut desen — `*.integration.test.ts`) | RLS politikaları dahil, mock değil gerçek DB |
| API contract | Zod şema testleri + (mobile geldiğinde) OpenAPI/tRPC tip kontrolü | Route Handler ↔ client sözleşmesi |
| E2E | Playwright (mevcut) | Kritik kullanıcı akışları |
| Migration | Şema migration'ı test DB'sinde uygulanıp geri-alınabilirlik kontrolü | Her migration için |
| Load | k6/Artillery — **concurrent kullanıcı ≠ toplam kayıtlı kullanıcı** ayrımıyla senaryo | Aşağıya bkz. |
| Chaos/failure (seçici) | AI provider timeout simülasyonu, queue durdurma senaryosu | Bölüm 11'deki failure boundary'leri doğrulamak için — abartılı chaos-engineering altyapısı değil, hedefli senaryo testleri |

**Load senaryoları (toplam kayıtlı ≠ eşzamanlı):**

| Toplam kayıtlı | Gerçekçi eşzamanlı (~%2-5) | Senaryo odağı |
|---|---|---|
| 1K | ~20-50 | Temel fonksiyonellik altında gecikme |
| 10K | ~200-500 | DB bağlantı havuzu doygunluğu, dashboard p95 |
| 100K | ~2-5K | Feed sorgusu, queue derinliği, AI job backlog |
| 1M+ | ~20-50K | Bölüm 12 tetikleyicilerinin gerçekten ateşlendiği nokta — bu ölçekte mimari zaten evrilmiş olmalı |

---

## 16. COST EVOLUTION

| Aşama | En büyük maliyet kalemi | Not |
|---|---|---|
| 0-1K kullanıcı | Vercel + Supabase temel katman, AI token maliyeti | AI maliyeti, kullanıcı bazlı kota olmadan altyapı maliyetinden daha hızlı büyüyebilir — **gün 1'den kota şart** |
| 1K-100K | Supabase compute/storage, AI maliyeti tier-bazlı ölçekli | Redis/queue yalnızca tetikleyici ateşlendiğinde eklenir — erken eklenirse boşuna sabit maliyet |
| 100K-1M | Read replica, ayrık worker/realtime servis compute'u, medya bandwidth/CDN (social platform medya-ağırlıklı hâle gelir) | Görsel/video sıkıştırma + boyut limiti maliyeti kontrol altında tutar |
| 1M+ | Yönetilen Postgres tavanının yeniden değerlendirilmesi | O an ayrı bir karar; bugün bütçelenmez |

---

## 17. MIGRATION PLAN (Mevcutan Seçilen Mimariye)

Bölüm 5'teki fazların somutlaştırılmış hâli — **bu doküman bu planı onaylatır, uygulamaz:**

1. **Faz 1 açılış işi:** `giris/actions.ts`'e `signUp` eklenmesi + e-posta doğrulama akışı; `/api/cron/nightly`'nin `OWNER_USER_ID` yerine tüm aktif kullanıcılar üzerinde iterasyona çevrilmesi; `subjects`/`topics`'in global referans tablosuna taşınması ve `user_topic_mastery` junction tablosunun eklenmesi (mevcut `topics.mastery_score` oradan taşınır); `profiles` tablosu.
2. **Faz 1 yapısal hazırlık:** `src/` içinde `domain/` klasörünün domain-bazlı alt klasörlere ayrılması (henüz ayrı npm workspace değil — tek `tsconfig` path alias yeterli); `packages/contracts` için Zod şemalarının `actions/*.schema.ts`'ten ortak bir konuma toplanması.
3. **Faz 2:** Gamification, Notification, AI Platform v1, Social v1 — yeni domain'ler yukarıdaki klasör sınırlarına yazılır; mevcut Learning/Assessment koduna dokunulmaz.
4. **Faz 3:** İlk gerçek servis çıkarımı (Bölüm 12 tetikleyicisi ateşlendiğinde) — o zaman `packages/*` gerçek pnpm/Turborepo workspace'e döner ve `apps/realtime` veya `apps/ai-worker` ayrı deploy edilir.

**Big-bang yok:** Her faz, önceki fazın üzerine **eklenir**; hiçbir fazda çalışan bir modül durdurulup yeniden yazılmaz.

---

## 18. WHAT NOT TO BUILD YET

- Kubernetes — tek deploy hedefi Vercel'de rahatça çalışırken gereksiz.
- Kafka/RabbitMQ — bu domain'in iş hacmi Postgres-native queue'yu çok aşmıyor.
- Redis — somut cache/rate-limit/hot-feed tetikleyicisi yok.
- Ayrı backend servisi (Nest/Spring/Go) — Bölüm 2, Bölüm 12 tetikleyicisi yok.
- Elasticsearch/OpenSearch — Postgres FTS bugünkü içerik hacminde yeterli.
- Çoklu-bölge/DB sharding — 1M+ tetikleyicisi öncesinde anlamsız.
- Gerçek zamanlı multiplayer oyun sunucusu (tick-bazlı, <200ms) — bugünkü "quiz battle" tipi oyunlar senkron request/response ile karşılanır; düşük-gecikmeli stateful oyun sunucusu yalnızca gerçek bir eşzamanlı-multiplayer-oyun inşa edildiğinde.
- Enterprise audit-trail altyapısı — hafif append-only log (Bölüm 13) yeterli.
- Kapsamlı chaos-engineering platformu — hedefli failure-boundary testleri (Bölüm 15) yeterli.

---

## 19. TOP 10 ARCHITECTURAL INVARIANTS

1. AI, core learning/assessment/gamification state'ini asla doğrudan mutasyona uğratamaz — her zaman domain validation'ından geçer.
2. Hiçbir client (web/mobile) kritik mutasyonlar için domain kurallarını atlayamaz — tüm yazma yolları aynı `packages/domain-*` fonksiyonlarından geçer.
3. Social/realtime/AI/analytics/notification kesintisi Learning/Assessment kritik yolunu (login → dashboard → quick log → tekrar akışı) asla bloklamaz.
4. Arka plan işleri idempotent olmak zorundadır (mevcut cron deseni — RT2-06 — tüm yeni job'lara da uygulanır).
5. Hiçbir domain, sözleşme (contract) olmadan başka bir domain'in verisine yazmaz; cross-domain etkiler event/queue üzerinden, doğrudan tablo erişimiyle değil.
6. RLS her kullanıcı-kapsamlı tabloda açıktır; service-role bağlantısı yalnızca kullanıcı-oturumu bağlamı olmayan process'lerde ve en-az-yetki ilkesiyle kullanılır.
7. Client'tan gelen oyun skoru/sonucu asla güvenilir kabul edilmez — sunucu taraflı yeniden hesaplama zorunludur.
8. Yeni bir servis, somut bir Bölüm 12 tetikleyicisi olmadan çıkarılmaz.
9. Her yeni domain, kendi tablolarının sahibidir ve `packages/domain-<isim>` altında framework-free çekirdek mantık + ince orkestrasyon ayrımını korur (mevcut `domain/`-`actions/` ayrımının deseni).
10. Ödeme/abonelik durumu yalnızca `Billing` domain'i tarafından yazılır; diğer domain'ler yalnızca `entitlement` okur, asla kendi mantığıyla yetki türetmez.

---

## Architecture Decision Records (özet)

**ADR-001 — Backend runtime TypeScript kalır, Java/Spring eklenmez.**
Bağlam: Spring Boot modüler monolit önerisi değerlendirildi (Aday C, Bölüm 2). Karar: reddedildi. Sonuç: uçtan uca tip paylaşımı korunur, ekip tek ekosistemde kalır, yeni gerçek-zamanlı iş yükleri (social/realtime/games) Node'un güçlü olduğu profile denk düşer.

**ADR-002 — Domain katmanı bugün Next.js içinde yaşar, ayrık servise Faz 3'ten önce geçilmez.**
Bağlam: Aday B (gün-1 NestJS ayrımı) somut bir tetikleyici olmadan erken karmaşıklık ekliyordu. Karar: `packages/domain-*` framework-free kalacak şekilde şimdiden yazılır (mevcut `src/domain/` bunu zaten yapıyor); gerçek ayrım Bölüm 12 tetikleyicisinde.

**ADR-003 — RLS, service-role bypass değil, per-request `auth.uid()` enjeksiyonu (`withRlsDb`) üzerinden birincil yetkilendirme katmanı olarak korunur.**
Bağlam: Ayrık backend servisi (Aday B/C) service-role bağlantısıyla RLS'yi fiilen etkisizleştirirdi. Karar: Domain kodu Next.js'in kendi runtime'ında kaldığı sürece RLS gerçek bir savunma katmanı olarak işlev görür; bu, Aday A'yı seçmenin somut güvenlik faydasıdır.

**ADR-004 — `subjects`/`topics` global referans tablosuna taşınır, kullanıcı başına kopyalanmaz.**
Bağlam: v1'de kullanıcı tek olduğu için bu ayrım görünmüyordu; çok-kullanıcıda satır kopyalama + içerik güncelleme fan-out sorunu yaratır. Karar: Faz 1'de şema değişikliği (Bölüm 17, madde 1).

**ADR-005 — Redis/Kafka/RabbitMQ/Kubernetes/ayrı arama altyapısı, ilgili Bölüm 12 tetikleyicisi ateşlenmeden eklenmez.**
Bağlam: "Büyük görünmek için" erken altyapı eklemek açıkça reddedildi (kullanıcı talebi). Karar: Bölüm 18'deki liste + Bölüm 12'deki metrik tetikleyicileri bağlayıcıdır.
