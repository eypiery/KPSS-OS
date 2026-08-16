import { sql } from "drizzle-orm";
import { check, pgTable, smallint, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { subjectCategoryEnum } from "./enums";

/**
 * 10.2 `subjects` — Dersler. P1-B: GLOBAL KATALOG (RT2-20, 8/7'nin devamı —
 * "seed sonrası sabit" ilkesi artık kullanıcı başına değil, tüm platform
 * için geçerli). `user_id` YOK — bu, gerçek KPSS sınav yapısının (Türkçe
 * 30, Matematik 30, Tarih 27, Coğrafya 18, Vatandaşlık 9, Güncel 6)
 * kullanıcıdan bağımsız, canonical metadata olduğu kararının yansımasıdır
 * (Phase1_Multiuser_Migration_Plan.md §6). RLS: herkese açık okuma, yazma
 * yalnızca service-role (migration/seed) — bkz. migration 0020.
 */
export const subjects = pgTable(
  "subjects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    name: text("name").notNull(),
    category: subjectCategoryEnum("category").notNull(),
    examQuestionCount: smallint("exam_question_count").notNull(),
    color: text("color").notNull(),
    sortOrder: smallint("sort_order").notNull(),
  },
  (table) => [
    unique("subjects_name_key").on(table.name),
    check("subjects_exam_question_count_check", sql`${table.examQuestionCount} > 0`),
  ],
);
