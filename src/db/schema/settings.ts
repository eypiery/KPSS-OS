import { sql } from "drizzle-orm";
import { check, date, jsonb, numeric, pgTable, smallint, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { authUsers } from "./profiles";

/**
 * 10.1 `settings` — Sistem Ayarları (tek satır, kullanıcı başına).
 * P1-G Exit Gate #1 — ROOT user-owned tablo: `user_id` doğrudan
 * `auth.users(id)` ON DELETE CASCADE (Referential Integrity Hardening).
 */
export const settings = pgTable(
  "settings",
  {
    ...ownerColumns(),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    examDate: date("exam_date").notNull().default("2026-10-04"),
    targetNetTotal: numeric("target_net_total", { precision: 5, scale: 2 }).notNull(),
    targetNets: jsonb("target_nets").notNull(),
    dailyReviewCap: smallint("daily_review_cap").notNull().default(40),
    srDebtThreshold: smallint("sr_debt_threshold").notNull().default(15),
    theme: text("theme").notNull().default("dark"),
    // P1-G Exit Gate #3 (Refresh Fan-Out Scaling) — bounded/fair nightly
    // refresh scheduler state. `date` (TIMESTAMPTZ değil): `app_today()`
    // Europe/Istanbul'da tanımlı (`select (now() at time zone 'Europe/
    // Istanbul')::date`); bir TIMESTAMPTZ sütununu `app_today()`'e karşı
    // karşılaştırmak session `TimeZone` GUC'una göre implicit cast riski
    // taşır (final audit "Timezone/Date Semantics"). `date` yalnızca YAZMA
    // anında `app_today()`'den normalize edilir — okuma anında hiçbir
    // timezone dönüşümüne gerek kalmaz. Yalnızca BAŞARILI (`refreshUserState
    // (...).ok === true`) refresh sonrası, `refreshUserState`'in KENDİ
    // hesapladığı `refreshDate`'le yazılır (route/cron'un ayrı bir `app_today
    // ()` çağrısıyla DEĞİL) — computation ile success marker arasında gece
    // yarısı geçişi riskini yapısal olarak eler.
    lastRefreshDate: date("last_refresh_date"),
    // Her seçim sonrası (başarı/başarısızlık FARK ETMEKSİZİN) yazılır —
    // fairness/rotation anahtarı. `last_refresh_date`'ten AYRI: biri
    // "ne zaman denendi" (adalet), diğeri "ne zaman başarıyla tamamlandı"
    // (günlük eşik) sorusunu cevaplar — ikisi karıştırılırsa sürekli
    // başarısız olan kullanıcılar kuyruğun başını sonsuza kadar işgal
    // edebilir (final audit "Success vs Attempt State").
    lastRefreshAttemptAt: timestamp("last_refresh_attempt_at", { withTimezone: true }),
  },
  (table) => [
    unique("settings_user_id_key").on(table.userId),
    check(
      "settings_daily_review_cap_check",
      sql`${table.dailyReviewCap} between 10 and 100`,
    ),
    check("settings_sr_debt_threshold_check", sql`${table.srDebtThreshold} >= 0`),
  ],
);
