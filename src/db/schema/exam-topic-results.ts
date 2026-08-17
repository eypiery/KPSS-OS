import { sql } from "drizzle-orm";
import { check, foreignKey, pgTable, smallint, unique, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { exams } from "./exams";
import { topics } from "./topics";

/**
 * 10.12 `exam_topic_results` — Deneme Konu Kırılımı (opsiyonel giriş). correct_count normalizasyon paydasıdır (RT2-11).
 *
 * P1-G Exit Gate #1 — doğrudan `auth.users` FK YOK: bu tablo `exams`'ın
 * composite ownership FK'si (`ON DELETE CASCADE`, korunur) üzerinden miras
 * yoluyla temizlenir (Referential Integrity Hardening — Recommended
 * Architecture, "3 CASCADE-inheriting child").
 */
export const examTopicResults = pgTable(
  "exam_topic_results",
  {
    ...ownerColumns(),
    examId: uuid("exam_id").notNull(),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id),
    correctCount: smallint("correct_count").notNull().default(0),
    wrongCount: smallint("wrong_count").notNull().default(0),
    blankCount: smallint("blank_count").notNull().default(0),
  },
  (table) => [
    foreignKey({
      columns: [table.examId, table.userId],
      foreignColumns: [exams.id, exams.userId],
      name: "exam_topic_results_exam_id_user_id_fk",
    }).onDelete("cascade"),
    // unique(exam_id, topic_id) leftmost-prefix ile (exam_id) sorgularını da
    // karşılar — Bölüm 11.2'deki ayrı (exam_id) indeksi bu yüzden tekrarlanmaz.
    unique("exam_topic_results_exam_id_topic_id_key").on(table.examId, table.topicId),
    check("exam_topic_results_correct_count_check", sql`${table.correctCount} >= 0`),
    check("exam_topic_results_wrong_count_check", sql`${table.wrongCount} >= 0`),
    check("exam_topic_results_blank_count_check", sql`${table.blankCount} >= 0`),
  ],
);
