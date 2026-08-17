import { sql } from "drizzle-orm";
import { check, date, index, pgTable, smallint, text, unique, uuid } from "drizzle-orm/pg-core";
import { APP_TODAY_DEFAULT, ownerColumns } from "./common";
import { examTypeEnum } from "./enums";
import { authUsers } from "./profiles";

/**
 * 10.10 `exams` — Denemeler.
 * P1-G Exit Gate #1 — ROOT user-owned tablo: `user_id` doğrudan
 * `auth.users(id)` ON DELETE CASCADE. `unique(id, user_id)` —
 * `exam_subject_results`/`exam_topic_results`/`wrong_answers`'ın composite
 * ownership FK'lerinin hedefi.
 */
export const exams = pgTable(
  "exams",
  {
    ...ownerColumns(),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    date: date("date").notNull().default(APP_TODAY_DEFAULT),
    name: text("name").notNull(),
    publisher: text("publisher"),
    type: examTypeEnum("type").notNull(),
    durationMin: smallint("duration_min"),
    totalQuestions: smallint("total_questions").notNull(),
    note: text("note"),
  },
  (table) => [
    unique("exams_id_user_id_key").on(table.id, table.userId),
    check("exams_duration_min_check", sql`${table.durationMin} > 0`),
    index("exams_user_date_idx").on(table.userId, table.date),
  ],
);
