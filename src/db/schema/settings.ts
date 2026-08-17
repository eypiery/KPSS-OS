import { sql } from "drizzle-orm";
import { check, date, jsonb, numeric, pgTable, smallint, text, unique, uuid } from "drizzle-orm/pg-core";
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
