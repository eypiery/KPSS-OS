# KPSS OS

Uzun vadeli, çok kullanıcılı bir öğrenme platformu (learning + AI + games + social + gamification). **Canonical mimari:** [`docs/architecture/PLATFORM_ARCHITECTURE.md`](docs/architecture/PLATFORM_ARCHITECTURE.md) — okumadan önce bkz. [`docs/architecture/README.md`](docs/architecture/README.md).

`docs/architecture/KPSS_OS_Architecture_Final_v1.0.md`, `docs/architecture/archive/KPSS_OS_Architecture_v2.0.md` ve `docs/planning/KPSS_OS_Implementation_Plan_v1_0.md` **superseded / arşiv** belgelerdir; güncel hedef mimari ve göç planı [`docs/architecture/PLATFORM_ARCHITECTURE.md`](docs/architecture/PLATFORM_ARCHITECTURE.md) ile [`docs/architecture/MIGRATION_ROADMAP.md`](docs/architecture/MIGRATION_ROADMAP.md) içinde tanımlıdır.

> **Yayın Durumu:** Yerel geliştirme ve doğrulama (`LOCAL_READY` / `DEV_READY`) aktifken üretim yayını **`NO_GO`** durumundadır. Tüm yayın kapıları, `OA-1`..`OA-12` sahip aksiyonları ve ertelenen dış sertifikasyonlar için bkz. [`docs/release/PUBLISH_READINESS.md`](docs/release/PUBLISH_READINESS.md), [`docs/release/GO_NO_GO.md`](docs/release/GO_NO_GO.md) ve [`docs/release/ENV_MANIFEST.md`](docs/release/ENV_MANIFEST.md).

## Yığın

- **Core BFF & Web:** Next.js 15 (App Router) · React 19 · Drizzle ORM · Supabase (Postgres + Auth + Storage) · Tailwind v4 + shadcn/ui · Zustand
- **Node/TS Servisleri (`services/*` — 11 servis):** `ai-api`, `analytics-api`, `content-api`, `exams-api`, `game-api`, `notifications-api`, `planner-api`, `progress-api`, `read-api`, `settings-api`, `social-api` (ve `packages/*` paylaşılan kontratlar/çekirdek)
- **Spring Platform (`services/spring-platform`):** Java / Spring Boot modüler monolit (`platform-app` + context modülleri)
- **Realtime Game (`services/realtime-game`):** Go temeli (yerel kontrat/yük doğrulaması; canlı üretim geçişi D-FP-11 uyarınca ertelenmiştir)
- **Test & Kalite:** Vitest · Playwright · `tsc` · ESLint · Mimari sınır denetleyicisi (`test:boundaries`)

## Kurulum

### Seçenek A — Yalnızca Core BFF (hızlı geliştirme)

1. `.env.example` dosyasını `.env.local` olarak kopyalayın ve Supabase/Postgres değerlerinizi girin (`docs/release/ENV_MANIFEST.md` içindeki Core BFF zorunlu değişkenleri `src/lib/env.ts` tarafından doğrulanır).
2. Bağımlılıkları kurun: `npm install`
3. Migration'ları uygulayın: `npm run db:migrate`
4. Asgari seed'i (dersler + program/ayarlar) yükleyin: `npm run db:seed`
   > **Not (`OWNER_USER_ID` / `OA-12`):** Seed ve `/api/cron/nightly` akışlarında tek-sahip varsayımıyla `OWNER_USER_ID` kullanılmaktadır; kullanıcı kayıt ekranı [`src/app/(auth)/kayit/page.tsx`](src/app/(auth)/kayit/page.tsx) mevcuttur, ancak gerçek kullanıcılara açılmadan önce `OA-12` (çok-kullanıcı seed/cron denetimi) ve `OA-5` (Kullanım Koşulları / Gizlilik / KVKK) tamamlanmalıdır.
5. `npm run dev`

### Seçenek B — Birleşik Çoklu Servis Yerel Yığını (Composed Local Stack)

Tüm yerel ürün topolojisini (11 Node servisi, `read-api-worker`, 6 outbox relay işçisi, `notifications-worker` / `notifications-consumer`, Spring `platform-app`, yerel identity stub ve Supabase uyumlu Core DB) ayağa kaldırmak için:

1. Docker Desktop ve Java/Maven ortamının hazır olduğundan emin olun.
2. Core üretim derlemesini oluşturun: `npm run build`
3. Birleşik yerel yığını başlatın (`docker-compose.services.yml` + `docker-compose.final.yml` + `scripts/final/stack.mjs`):
   - `node scripts/final/stack.mjs up` *(kayıtlı `final:stack` script'i ile eşdeğerdir)*
   - Durum denetimi: `node scripts/final/stack.mjs status`
   - Ortam çıktısı: `node scripts/final/stack.mjs env --json`
   - Kapatma: `node scripts/final/stack.mjs down`
4. Yalnızca Docker Compose alt servislerini kullanmak isterseniz: `docker compose -f docker-compose.services.yml up -d`

## Script'ler

| Komut | Açıklama |
|---|---|
| `npm run dev` / `build` / `start` | Next.js Core BFF geliştirme / derleme / üretim çalıştırma |
| `npm run lint` / `typecheck` | ESLint / `tsc --noEmit` |
| `npm run db:generate` / `db:migrate` / `db:seed` | Drizzle migration üretimi / uygulaması / asgari seed |
| `npm run <svc>:dev` / `build` / `start` / `db:migrate` | `game`, `ai`, `social`, `content`, `progress`, `analytics`, `exams`, `settings`, `planner` çalışma alanı servisleri (`read-api` ve `notifications-api` için `-w @kpss/read-api` / `-w @kpss/notifications-api` kullanılır) |
| `npm run contracts:generate` / `contracts:check` | Dil-bağımsız kontrat kod üretimi ve doğrulaması |
| `npm run curriculum:generate` / `curriculum:check` | Kanonik müfredat projeksiyonu üretimi ve doğrulaması |
| `npm run spring:check` / `spring:test` / `spring:build` / `spring:container:smoke` | Spring `platform-app` doğrulama, test, jar derleme ve konteyner smoke |
| `npm run test` / `test:unit` / `test:watch` | Vitest birim ve kontrat testleri |
| `npm run test:integration` | Vitest entegrasyon testleri (`vitest.integration.config.ts`) |
| `npm run test:e2e` | Standart Playwright E2E testleri (`OA-1` TEST Supabase projesi gerektirir) |
| `npm run test:boundaries` | Mimari sınırlar, M8 yönetişim ve `NEXT_PUBLIC_*` / DB sahiplik denetleyicisi |
| `npm run test:migration` / `test:security-gate` / `test:journeys` | Göç çerçevesi, C3 çapraz-kullanıcı kapısı ve 24 M38 yolculuk manifesti |
| `npm run final:stack` (`node scripts/final/stack.mjs`) | Final Phase birleşik yerel yığın orkestrasyonu (`up` / `status` / `down` / `env`) |
| `npm run test:final:visual` (`npx playwright test -c playwright.final.config.ts --project=w375 --project=w430 --project=w768 --project=w1440 --project=w1920`) | 5 kırılım görsel doğrulama şeridi |
| `npm run test:final:a11y` (`npx playwright test -c playwright.final.config.ts --project=w375 --project=w1440 e2e/final/a11y/a11y.spec.ts`) | Erişilebilirlik alt-kümesi şeridi (`D-FP-9`) |
| `npm run test:final:e2e` (`npx playwright test -c playwright.final.config.ts --project=journeys`) | Yerel identity stub ile `FP-J3` yolculuk kopyaları |
| `npm run test:final:dr` (`npx tsx scripts/final/dr-drill.ts`) | Tüm yerel mantıksal veritabanları için yedek/geri yükleme tatbikatı (`FP-DR`) |
| `npm run test:final:perf` (`npx tsx scripts/final/perf-budget.ts`) | Yerel performans bütçesi ölçümü (`FP-PERF`, `INDICATIVE_LOCAL`) |
| `npm run test:final:index` (`npx tsx scripts/final/index.ts`) | Kanıt indeksi ve `DEV_READY(F)` kapı değerlendirmesi (`FP-EV`) |

## Yapı

```
src/app/(auth)/         Giriş (/giris) ve kayıt (/kayit) ekranları + auth action'ları
src/app/(app)/          Korumalı uygulama kabuğu (middleware ile korunur)
src/components/         Paylaşılan UI (ui/, shell/, dashboard/, auth/)
src/db/                 Drizzle şeması, RLS/PG client'lar, migration'lar ve seed
src/lib/                env doğrulama, Supabase client'ları, api-edge istemcileri, göç yönlendirme
services/               11 Node/TS servisi + spring-platform (Java) + realtime-game (Go)
packages/               Paylaşılan kontratlar, service-core, curriculum, planner-program, study-content, external-integrations
contracts/              Dil-bağımsız JSON şemaları ve kod üreteci
scripts/final/          Birleşik yerel yığın, identity stub, DR tatbikatı, performans ve kanıt indeksi
docs/architecture/      PLATFORM_ARCHITECTURE.md, MIGRATION_ROADMAP.md, DEFERRED_EXTERNAL_GATES.md
docs/release/           ENV_MANIFEST.md, PUBLISH_READINESS.md, GO_NO_GO.md
```
