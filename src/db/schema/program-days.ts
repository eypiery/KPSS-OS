import { sql } from "drizzle-orm";
import { boolean, check, date, pgTable, smallint, text, timestamp, unique } from "drizzle-orm/pg-core";
import { APP_TODAY_DEFAULT, ownerColumns } from "./common";
import { programPhaseEnum } from "./enums";

/** 10.4 `program_days` — Program Günleri (82 satır seed, S1). */
export const programDays = pgTable(
  "program_days",
  {
    ...ownerColumns(),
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
    check("program_days_day_number_check", sql`${table.dayNumber} between 1 and 82`),
  ],
);
