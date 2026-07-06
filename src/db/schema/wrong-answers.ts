import { sql } from "drizzle-orm";
import { check, index, pgTable, smallint, text, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { difficultyEnum, waStatusEnum } from "./enums";
import { exams } from "./exams";
import { subjects } from "./subjects";
import { MISTAKE_REASONS } from "./taxonomies";
import { topics } from "./topics";

const mistakeReasonList = MISTAKE_REASONS.map((r) => `'${r}'`).join(", ");

/** 10.7 `wrong_answers` — Yanlış Defteri. Foto MVP-sonrası (RT2-14). */
export const wrongAnswers = pgTable(
  "wrong_answers",
  {
    ...ownerColumns(),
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
    examId: uuid("exam_id").references(() => exams.id),
  },
  (table) => [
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
