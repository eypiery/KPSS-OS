import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, smallint, text, unique, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { difficultyEnum, waStatusEnum } from "./enums";
import { exams } from "./exams";
import { authUsers } from "./profiles";
import { subjects } from "./subjects";
import { MISTAKE_REASONS } from "./taxonomies";
import { topics } from "./topics";

const mistakeReasonList = MISTAKE_REASONS.map((r) => `'${r}'`).join(", ");

/**
 * 10.7 `wrong_answers` — Yanlış Defteri. Foto MVP-sonrası (RT2-14).
 *
 * P1-G Exit Gate #1 — `user_id` doğrudan `auth.users(id)` ON DELETE CASCADE
 * (ROOT — `exam_id` nullable olduğundan `exams`'a güvenilemez). `unique(id,
 * user_id)` — `sr_items`'ın composite ownership FK'sinin hedefi. `exam_id`
 * artık composite ownership FK (`(exam_id, user_id) → exams(id, user_id)`).
 */
export const wrongAnswers = pgTable(
  "wrong_answers",
  {
    ...ownerColumns(),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id),
    photoPath: text("photo_path"),
    source: text("source"),
    difficulty: difficultyEnum("difficulty").notNull().default("orta"),
    mistakeReason: text("mistake_reason").notNull(),
    correctReasoning: text("correct_reasoning").notNull(),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    status: waStatusEnum("status").notNull().default("acik"),
    consecutiveCorrect: smallint("consecutive_correct").notNull().default(0),
    examId: uuid("exam_id"),
  },
  (table) => [
    unique("wrong_answers_id_user_id_key").on(table.id, table.userId),
    foreignKey({
      columns: [table.examId, table.userId],
      foreignColumns: [exams.id, exams.userId],
      name: "wrong_answers_exam_id_user_id_fk",
    }),
    check(
      "wrong_answers_mistake_reason_check",
      sql.raw(`mistake_reason in (${mistakeReasonList})`),
    ),
    // Açık yanlış listesi — partial (Bölüm 11.2).
    index("wrong_answers_user_status_idx")
      .on(table.userId, table.status)
      .where(sql`${table.status} = 'acik'`),
  ],
);
