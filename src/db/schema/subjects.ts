import { sql } from "drizzle-orm";
import { check, pgTable, smallint, text, unique } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { subjectCategoryEnum } from "./enums";

/** 10.2 `subjects` — Dersler (seed sonrası sabit — RT2-20, 8/7). */
export const subjects = pgTable(
  "subjects",
  {
    ...ownerColumns(),
    name: text("name").notNull(),
    category: subjectCategoryEnum("category").notNull(),
    examQuestionCount: smallint("exam_question_count").notNull(),
    color: text("color").notNull(),
    sortOrder: smallint("sort_order").notNull(),
  },
  (table) => [
    unique("subjects_user_id_name_key").on(table.userId, table.name),
    check("subjects_exam_question_count_check", sql`${table.examQuestionCount} > 0`),
  ],
);
