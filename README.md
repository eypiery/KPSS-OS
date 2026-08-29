# KPSS OS

Uzun vadeli, çok kullanıcılı bir öğrenme platformu (learning + AI + games + social + gamification). **Canonical mimari:** [`docs/architecture/KPSS_OS_Architecture_v2.0.md`](docs/architecture/KPSS_OS_Architecture_v2.0.md) — okumadan önce bkz. [`docs/architecture/README.md`](docs/architecture/README.md).

`docs/architecture/KPSS_OS_Architecture_Final_v1.0.md` ve `docs/planning/KPSS_OS_Implementation_Plan_v1_0.md` **superseded**'dir: KPSS domain modelinin (net, hakimiyet, disiplin, SR, devir) ve ilk tek-kullanıcı MVP fazının tarihsel kaynağı olarak değerlidirler, ama artık ürün kapsamını tanımlamazlar.

> **Not (geçiş durumu):** Aşağıdaki kurulum adımları hâlâ v1'in tek-hesap akışını yansıtıyor — çok-kullanıcı kayıt akışı v2.0 Faz 1'de eklenecek (bkz. mimari Bölüm 17). Bu README, o değişiklik koda yansıdığında güncellenmelidir.

## Yığın

Next.js 15 (App Router) · Drizzle ORM · Supabase (Postgres + Auth) · Tailwind v4 + shadcn/ui · Zustand · Vitest + Playwright.

## Kurulum

1. `.env.example` dosyasını `.env.local` olarak kopyalayın ve gerçek Supabase proje bilgilerinizi girin (Project Settings → API / Database → Connection string).
2. Bağımlılıkları kurun: `npm install`
3. Migration'ları uygulayın: `npm run db:migrate`
4. Asgari seed'i (dersler + ayarlar) yükleyin: `npm run db:seed`
5. Supabase Dashboard → Authentication → Users üzerinden **tek** hesabı elle oluşturun (kayıt akışı kasıtlı olarak kapalıdır — bkz. Mimari Bölüm 12.1) ve kullanıcının UID'sini `.env.local`'deki `OWNER_USER_ID`'ye yazın.
6. `npm run dev`

## Script'ler

| Komut | Açıklama |
|---|---|
| `npm run dev` / `build` / `start` | Next.js geliştirme/derleme/çalıştırma |
| `npm run lint` / `typecheck` | ESLint / `tsc --noEmit` |
| `npm run db:generate` | Drizzle şemasından migration üretir |
| `npm run db:migrate` | Bekleyen migration'ları uygular |
| `npm run db:seed` | Dersler + ayarlar asgari seed'ini yükler |
| `npm run test` / `test:watch` | Vitest (birim + entegrasyon) |
| `npm run test:e2e` | Playwright uçtan uca testleri |

## Yapı

```
src/app/(auth)/giris/   Giriş ekranı + signIn/signOut server action'ları
src/app/(app)/          Korumalı uygulama kabuğu (middleware ile korunur)
src/components/shell/   Üst çubuk, sidebar, mobil tab bar, FAB
src/components/ui/      shadcn/ui taban bileşenleri
src/db/schema/          Drizzle tablo/enum tanımları (tek doğruluk kaynağı)
src/db/migrations/      Uygulanacak SQL migration'ları (sırayla)
src/lib/                env doğrulama, Supabase server client'ları
```
