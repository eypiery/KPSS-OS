import { sql } from "drizzle-orm";
import { boolean, check, date, pgTable, smallint, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { APP_TODAY_DEFAULT, ownerColumns } from "./common";
import { programPhaseEnum } from "./enums";
import { authUsers } from "./profiles";

/**
 * 10.4 `program_days` — Program Günleri (82 satır seed, S1).
 * P1-G Exit Gate #1 — ROOT user-owned tablo: `user_id` doğrudan
 * `auth.users(id)` ON DELETE CASCADE. `unique(id, user_id)` — `tasks`'ın
 * composite ownership FK'sinin (Referential Integrity Hardening) hedefi;
 * `id` zaten PK ile tekil, bu yalnız çift-kolonlu FK referansı için gerekir.
 */
export const programDays = pgTable(
  "program_days",
  {
    ...ownerColumns(),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    date: date("date").notNull().default(APP_TODAY_DEFAULT),
    dayNumber: smallint("day_number").notNull(),
    phase: programPhaseEnum("phase").notNull(),
    isBuffer: boolean("is_buffer").notNull().default(false),
    isExamDay: boolean("is_exam_day").notNull().default(false),
    isRestDay: boolean("is_rest_day").notNull().default(false),
    note: text("note"),
    // Erozyon görünürlüğü — enterprise audit trail yerine hafif alanlar (RT2-17)
    editedAt: timestamp("edited_at", { withTimezone: true }),
    editNote: text("edit_note"),
    // Gece kapanışının günü mühürlediği an — idempotency anahtarı (Bölüm 21.1)
    closedAt: timestamp("closed_at", { withTimezone: true }),
  },
  (table) => [
    unique("program_days_user_id_date_key").on(table.userId, table.date),
    unique("program_days_id_user_id_key").on(table.id, table.userId),
    check("program_days_day_number_check", sql`${table.dayNumber} between 1 and 82`),
  ],
);
