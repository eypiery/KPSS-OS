import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { ownerColumns } from "./common";
import { taskStatusEnum, taskTypeEnum } from "./enums";
import { programDays } from "./program-days";
import { authUsers } from "./profiles";
import { subjects } from "./subjects";
import { topics } from "./topics";

/**
 * 10.5 `tasks` — Görevler. `completed_questions` YOK — SUM türevi (RT2-05).
 *
 * P1-G Exit Gate #1 (Referential Integrity Hardening):
 * - `user_id` doğrudan `auth.users(id)` ON DELETE CASCADE (ROOT).
 * - `unique(id, user_id)` — `study_sessions`'ın composite ownership FK'sinin
 *   hedefi.
 * - `program_day_id`/`carried_from_task_id` artık composite ownership FK
 *   (`(child_id, user_id) → parent(id, user_id)`) — tek-kolonlu FK'lerin
 *   yerini alır; ON DELETE davranışı (NO ACTION) BİREBİR korunur, yalnızca
 *   "referans edilen satır A'ya aitse, referans eden satır da A'ya ait
 *   OLMAK ZORUNDA" garantisi eklenir (audit'te kanıtlanan gerçek gedik:
 *   `createStudySessionCore` gibi yollar client-supplied bir parent id'yi
 *   sahiplik kontrolü olmadan yazabiliyordu — bu artık DB seviyesinde
 *   yapısal olarak imkânsız).
 */
export const tasks = pgTable(
  "tasks",
  {
    ...ownerColumns(),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    programDayId: uuid("program_day_id").notNull(),
    subjectId: uuid("subject_id").references(() => subjects.id),
    topicId: uuid("topic_id").references(() => topics.id),
    type: taskTypeEnum("type").notNull(),
    title: text("title").notNull(),
    targetQuestions: smallint("target_questions"),
    status: taskStatusEnum("status").notNull().default("bekliyor"),
    carriedFromTaskId: uuid("carried_from_task_id"),
    carryCount: smallint("carry_count").notNull().default(0),
    sortOrder: smallint("sort_order").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelNote: text("cancel_note"),
  },
  (table) => [
    unique("tasks_id_user_id_key").on(table.id, table.userId),
    foreignKey({
      columns: [table.programDayId, table.userId],
      foreignColumns: [programDays.id, programDays.userId],
      name: "tasks_program_day_id_user_id_fk",
    }),
    foreignKey({
      columns: [table.carriedFromTaskId, table.userId],
      foreignColumns: [table.id, table.userId],
      name: "tasks_carried_from_task_id_user_id_fk",
    }),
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
