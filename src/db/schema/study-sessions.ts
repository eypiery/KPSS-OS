import { sql } from "drizzle-orm";
import { check, date, foreignKey, index, pgTable, smallint, text, unique, uuid } from "drizzle-orm/pg-core";
import { APP_TODAY_DEFAULT, ownerColumns } from "./common";
import { authUsers } from "./profiles";
import { subjects } from "./subjects";
import { tasks } from "./tasks";
import { topics } from "./topics";

/**
 * 10.6 `study_sessions` — Çalışma Kayıtları (Quick Log). Düzenlenebilir/silinebilir (RT2-04).
 *
 * P1-G Exit Gate #1 — `user_id` doğrudan `auth.users(id)` ON DELETE CASCADE
 * (ROOT — `task_id` nullable olduğundan `tasks`'a güvenilemez). `task_id`
 * artık composite ownership FK (`(task_id, user_id) → tasks(id, user_id)`)
 * — audit'te kanıtlanan gerçek gedik (`createStudySessionCore` client-
 * supplied `taskId`'nin sahipliğini INSERT'ten ÖNCE kontrol etmiyordu) DB
 * seviyesinde yapısal olarak kapatılır; ON DELETE davranışı (NO ACTION)
 * korunur.
 */
export const studySessions = pgTable(
  "study_sessions",
  {
    ...ownerColumns(),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    date: date("date").notNull().default(APP_TODAY_DEFAULT),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id),
    topicId: uuid("topic_id").references(() => topics.id),
    taskId: uuid("task_id"),
    questionCount: smallint("question_count").notNull(),
    // NOT NULL: "correct+wrong+blank = question_count" kısıtının (Veri bütünlüğü,
    // Bölüm 10.6) teeth taşıması için üçü de dolu olmalı — Postgres'te NULL'lı
    // karşılaştırma UNKNOWN döner ve check'i sessizce atlar.
    correct: smallint("correct").notNull().default(0),
    wrong: smallint("wrong").notNull().default(0),
    blank: smallint("blank").notNull().default(0),
    durationMin: smallint("duration_min"),
    source: text("source"),
    note: text("note"),
  },
  (table) => [
    // SOCIAL-S2 (migration 0039) — `social_posts.study_session_id`in composite
    // ownership FK hedefi (`wrong_answers`/`exams`'ın 0026'daki aynı deseni).
    unique("study_sessions_id_user_id_key").on(table.id, table.userId),
    foreignKey({
      columns: [table.taskId, table.userId],
      foreignColumns: [tasks.id, tasks.userId],
      name: "study_sessions_task_id_user_id_fk",
    }),
    check("study_sessions_question_count_check", sql`${table.questionCount} >= 0`),
    check("study_sessions_correct_check", sql`${table.correct} >= 0`),
    check("study_sessions_wrong_check", sql`${table.wrong} >= 0`),
    check("study_sessions_blank_check", sql`${table.blank} >= 0`),
    check("study_sessions_duration_min_check", sql`${table.durationMin} >= 0`),
    check(
      "study_sessions_sum_check",
      sql`${table.correct} + ${table.wrong} + ${table.blank} = ${table.questionCount}`,
    ),
    // Tarih bazlı tüm okumalar (Bölüm 11.2).
    index("study_sessions_user_date_idx").on(table.userId, table.date),
    // Ders trend grafikleri (Bölüm 11.2).
    index("study_sessions_subject_date_idx").on(table.subjectId, table.date),
    // `completed_questions` SUM türevi (RT2-05, Bölüm 11.2).
    index("study_sessions_task_id_idx").on(table.taskId),
  ],
);
