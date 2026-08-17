import { sql } from "drizzle-orm";
import {
  check,
  type AnyPgColumn,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { taskStatusEnum, taskTypeEnum } from "./enums";
import { programDays } from "./program-days";
import { subjects } from "./subjects";
import { topics } from "./topics";

/** 10.5 `tasks` — Görevler. `completed_questions` YOK — SUM türevi (RT2-05). */
export const tasks = pgTable(
  "tasks",
  {
    ...ownerColumns(),
    programDayId: uuid("program_day_id")
      .notNull()
      .references(() => programDays.id),
    subjectId: uuid("subject_id").references(() => subjects.id),
    topicId: uuid("topic_id").references(() => topics.id),
    type: taskTypeEnum("type").notNull(),
    title: text("title").notNull(),
    targetQuestions: smallint("target_questions"),
    status: taskStatusEnum("status").notNull().default("bekliyor"),
    carriedFromTaskId: uuid("carried_from_task_id").references(
      (): AnyPgColumn => tasks.id,
    ),
    carryCount: smallint("carry_count").notNull().default(0),
    sortOrder: smallint("sort_order").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelNote: text("cancel_note"),
  },
  (table) => [
    // Çift devir kopyasını engeller (RT2-06) — yalnızca gerçek devirlerde (carried_from_task_id NOT NULL) geçerli.
    uniqueIndex("tasks_carry_uniqueness")
      .on(table.userId, table.carriedFromTaskId, table.programDayId)
      .where(sql`${table.carriedFromTaskId} is not null`),
    // P1-F — ilk-oluşturma (devir olmayan) görevleri için tekillik garantisi;
    // yukarıdakinin aynası (carried_from_task_id IS NULL). Provisioning'in
    // concurrency güvenliğinde advisory lock'a ek savunma katmanı.
    uniqueIndex("tasks_initial_uniqueness")
      .on(table.userId, table.programDayId, table.sortOrder)
      .where(sql`${table.carriedFromTaskId} is null`),
    check("tasks_target_questions_check", sql`${table.targetQuestions} >= 0`),
    check("tasks_carry_count_check", sql`${table.carryCount} <= 2`),
    check(
      "tasks_cancel_note_required_check",
      sql`(${table.status} <> 'iptal') OR (${table.cancelNote} is not null)`,
    ),
    // Gün ekranı görev listesi (Bölüm 11.2).
    index("tasks_program_day_status_idx").on(table.programDayId, table.status),
  ],
);
