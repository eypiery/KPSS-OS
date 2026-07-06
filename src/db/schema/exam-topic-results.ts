import { sql } from "drizzle-orm";
import { check, pgTable, smallint, unique, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { exams } from "./exams";
import { topics } from "./topics";

/** 10.12 `exam_topic_results` — Deneme Konu Kırılımı (opsiyonel giriş). correct_count normalizasyon paydasıdır (RT2-11). */
export const examTopicResults = pgTable(
  "exam_topic_results",
  {
    ...ownerColumns(),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id),
    correctCount: smallint("correct_count").notNull().default(0),
    wrongCount: smallint("wrong_count").notNull().default(0),
    blankCount: smallint("blank_count").notNull().default(0),
  },
  (table) => [
    // unique(exam_id, topic_id) leftmost-prefix ile (exam_id) sorgularını da
    // karşılar — Bölüm 11.2'deki ayrı (exam_id) indeksi bu yüzden tekrarlanmaz.
    unique("exam_topic_results_exam_id_topic_id_key").on(table.examId, table.topicId),
    check("exam_topic_results_correct_count_check", sql`${table.correctCount} >= 0`),
    check("exam_topic_results_wrong_count_check", sql`${table.wrongCount} >= 0`),
    check("exam_topic_results_blank_count_check", sql`${table.blankCount} >= 0`),
  ],
);
