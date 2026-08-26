import { sql } from "drizzle-orm";
import { boolean, check, date, jsonb, smallint, pgTable, unique, uuid } from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { authUsers } from "./profiles";

/**
 * 10.14 `daily_metrics` — Günlük Metrik Snapshot'ları.
 * Ham kayıtlardan (`study_sessions`, `tasks`, `sr_reviews`) deterministik
 * olarak yeniden üretilebilir bir görünümdür (8.1). `date` için DB-seviyesi
 * default YOKTUR — snapshot her zaman `report.ts` tarafından belirli bir
 * gün için açıkça `upsert on conflict(user_id, date)` ile yazılır.
 */
export const dailyMetrics = pgTable(
  "daily_metrics",
  {
    ...ownerColumns(),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    totalQuestions: smallint("total_questions").notNull().default(0),
    totalCorrect: smallint("total_correct").notNull().default(0),
    totalWrong: smallint("total_wrong").notNull().default(0),
    totalBlank: smallint("total_blank").notNull().default(0),
    perSubject: jsonb("per_subject").notNull(),
    studyMinutes: smallint("study_minutes").notNull().default(0),
    tasksTotal: smallint("tasks_total").notNull().default(0),
    tasksCompleted: smallint("tasks_completed").notNull().default(0),
    tasksCarried: smallint("tasks_carried").notNull().default(0),
    reviewsDue: smallint("reviews_due").notNull().default(0),
    reviewsDone: smallint("reviews_done").notNull().default(0),
    isNeutralDay: boolean("is_neutral_day").notNull().default(false),
    // Nötr günde null (RT2-13) — sıfır-payda disiplin hesaplanmaz, seri kırılmaz.
    disciplineScore: smallint("discipline_score"),
    streak: smallint("streak").notNull(),
  },
  (table) => [
    unique("daily_metrics_user_id_date_key").on(table.userId, table.date),
    // SOCIAL-S2 (migration 0039) — `social_posts.daily_metrics_id`in composite
    // ownership FK hedefi (streak paylaşımının kaynak satırı).
    unique("daily_metrics_id_user_id_key").on(table.id, table.userId),
    check(
      "daily_metrics_discipline_score_check",
      sql`${table.disciplineScore} between 0 and 100`,
    ),
  ],
);
