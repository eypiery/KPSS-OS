import { sql } from "drizzle-orm";
import { check, numeric, pgTable, smallint, unique, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { exams } from "./exams";
import { subjects } from "./subjects";

/** 10.11 `exam_subject_results` — Deneme Ders Sonuçları. `net` generated column — tek doğruluk kaynağı. */
export const examSubjectResults = pgTable(
  "exam_subject_results",
  {
    ...ownerColumns(),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id),
    correct: smallint("correct").notNull(),
    wrong: smallint("wrong").notNull(),
    blank: smallint("blank").notNull(),
    net: numeric("net", { precision: 5, scale: 2 }).generatedAlwaysAs(
      sql`(correct - (wrong / 4.0))`,
    ),
  },
  (table) => [
    // unique(exam_id, subject_id) leftmost-prefix ile (exam_id) sorgularını da
    // karşılar — Bölüm 11.2'deki ayrı (exam_id) indeksi bu yüzden tekrarlanmaz.
    unique("exam_subject_results_exam_id_subject_id_key").on(table.examId, table.subjectId),
    check("exam_subject_results_correct_check", sql`${table.correct} >= 0`),
    check("exam_subject_results_wrong_check", sql`${table.wrong} >= 0`),
    check("exam_subject_results_blank_check", sql`${table.blank} >= 0`),
  ],
);
