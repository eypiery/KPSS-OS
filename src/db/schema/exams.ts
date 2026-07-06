import { sql } from "drizzle-orm";
import { check, date, index, pgTable, smallint, text } from "drizzle-orm/pg-core";
import { APP_TODAY_DEFAULT, ownerColumns } from "./common";
import { examTypeEnum } from "./enums";

/** 10.10 `exams` — Denemeler. */
export const exams = pgTable(
  "exams",
  {
    ...ownerColumns(),
    date: date("date").notNull().default(APP_TODAY_DEFAULT),
    name: text("name").notNull(),
    publisher: text("publisher"),
    type: examTypeEnum("type").notNull(),
    durationMin: smallint("duration_min"),
    totalQuestions: smallint("total_questions").notNull(),
    note: text("note"),
  },
  (table) => [
    check("exams_duration_min_check", sql`${table.durationMin} > 0`),
    index("exams_user_date_idx").on(table.userId, table.date),
  ],
);
