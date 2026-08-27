/**
 * @fileoverview Temporary Core Database Adapter for Planner Repository.
 *
 * NOTE: This adapter is a transitional compatibility bridge that accesses the current
 * Core 'program_days' and 'tasks' tables before physical database isolation (PLANNER-DB-A).
 * Strict Boundary: It has ZERO direct access to settings, subjects, topics, study_sessions, or daily_metrics.
 */

import type postgres from "postgres";
import type {
  EnsureProgramProvisionedResponse,
  PlannerPhase,
  PlannerProgramDayDto,
  PlannerProgramOverviewDto,
  PlannerTaskDto,
  PlannerTaskStatus,
  PlannerTaskType,
  PlannerTodayDto,
  SetTaskStatusRequest,
} from "@kpss/contracts";
import {
  EXAM_DATE,
  PROGRAM_FIRST_DATE,
  getProgramSlice,
  type CanonicalMasterProgramDay,
} from "@kpss/planner-program";
import type {
  IPlannerContentProvider,
  IPlannerProgressProvider,
  IPlannerRepository,
} from "../domain/types.js";
import { decideTaskCarry } from "../domain/carryover.js";

interface DbProgramDayRow {
  id: string;
  user_id: string;
  date: string;
  day_number: number;
  phase: string;
  is_buffer: boolean;
  is_exam_day: boolean;
  is_rest_day: boolean;
  note: string | null;
  closed_at: string | null;
  tasks_count?: number;
  completed_tasks_count?: number;
}

interface DbTaskRow {
  id: string;
  program_day_id: string;
  user_id: string;
  subject_id: string | null;
  topic_id: string | null;
  type: string;
  title: string;
  target_questions: number | null;
  status: string;
  cancel_note: string | null;
  carried_from_task_id: string | null;
  carry_count: number;
  sort_order: number;
  completed_at: string | null;
  created_at: string | null;
}

function mapTaskRow(row: DbTaskRow): PlannerTaskDto {
  return {
    id: row.id,
    programDayId: row.program_day_id,
    userId: row.user_id,
    subjectId: row.subject_id,
    topicId: row.topic_id,
    type: row.type as PlannerTaskType,
    title: row.title,
    targetQuestions: row.target_questions !== null ? Number(row.target_questions) : null,
    status: row.status as PlannerTaskStatus,
    cancelNote: row.cancel_note,
    carriedFromTaskId: row.carried_from_task_id,
    carryCount: Number(row.carry_count ?? 0),
    sortOrder: Number(row.sort_order ?? 0),
    completedAt: row.completed_at,
    createdAt: row.created_at ?? undefined,
  };
}

function mapProgramDayRow(row: DbProgramDayRow, tasks: PlannerTaskDto[] = []): PlannerProgramDayDto {
  return {
    id: row.id,
    userId: row.user_id,
    date: row.date,
    dayNumber: Number(row.day_number),
    phase: row.phase as PlannerPhase,
    isBuffer: Boolean(row.is_buffer),
    isExamDay: Boolean(row.is_exam_day),
    isRestDay: Boolean(row.is_rest_day),
    note: row.note,
    closedAt: row.closed_at,
    tasks,
  };
}

export class TemporaryCorePlannerRepository implements IPlannerRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async getProgramOverview(userId: string): Promise<PlannerProgramOverviewDto> {
    const days = await this.sql<DbProgramDayRow[]>`
      SELECT
        d.id,
        d.date::text,
        d.day_number,
        d.phase,
        d.is_buffer,
        d.is_exam_day,
        d.is_rest_day,
        d.note,
        d.closed_at::text,
        COUNT(t.id)::int as "tasks_count",
        COUNT(CASE WHEN t.status = 'tamamlandi' THEN 1 END)::int as "completed_tasks_count"
      FROM program_days d
      LEFT JOIN tasks t ON t.program_day_id = d.id AND t.user_id = d.user_id
      WHERE d.user_id = ${userId}::uuid
      GROUP BY d.id, d.date, d.day_number, d.phase, d.is_buffer, d.is_exam_day, d.is_rest_day, d.note, d.closed_at
      ORDER BY d.day_number ASC
    `;

    const mappedDays = days.map((d) => ({
      id: d.id,
      date: d.date,
      dayNumber: Number(d.day_number),
      phase: d.phase as PlannerPhase,
      isBuffer: Boolean(d.is_buffer),
      isExamDay: Boolean(d.is_exam_day),
      isRestDay: Boolean(d.is_rest_day),
      note: d.note,
      closedAt: d.closed_at,
      tasksCount: Number(d.tasks_count ?? 0),
      completedTasksCount: Number(d.completed_tasks_count ?? 0),
    }));

    const completedDays = mappedDays.filter(
      (d) => d.closedAt !== null || (d.tasksCount > 0 && d.tasksCount === d.completedTasksCount),
    ).length;

    return {
      totalDays: mappedDays.length,
      completedDays,
      currentDayNumber: mappedDays[0]?.dayNumber ?? null,
      days: mappedDays,
    };
  }

  async getProgramDay(userId: string, dayNumber: number): Promise<PlannerProgramDayDto | null> {
    const dayRows = await this.sql<DbProgramDayRow[]>`
      SELECT id, user_id, date::text, day_number, phase, is_buffer, is_exam_day, is_rest_day, note, closed_at::text
      FROM program_days
      WHERE user_id = ${userId}::uuid AND day_number = ${dayNumber}
      LIMIT 1
    `;

    if (dayRows.length === 0) return null;

    const dayId = dayRows[0].id;
    const taskRows = await this.sql<DbTaskRow[]>`
      SELECT id, program_day_id, user_id, subject_id, topic_id, type, title, target_questions, status, cancel_note, carried_from_task_id, carry_count, sort_order, completed_at::text, created_at::text
      FROM tasks
      WHERE user_id = ${userId}::uuid AND program_day_id = ${dayId}::uuid
      ORDER BY sort_order ASC
    `;

    const tasks = taskRows.map(mapTaskRow);
    return mapProgramDayRow(dayRows[0], tasks);
  }

  async getProgramDayByDate(userId: string, date: string): Promise<PlannerProgramDayDto | null> {
    const dayRows = await this.sql<DbProgramDayRow[]>`
      SELECT id, user_id, date::text, day_number, phase, is_buffer, is_exam_day, is_rest_day, note, closed_at::text
      FROM program_days
      WHERE user_id = ${userId}::uuid AND date = ${date}::date
      LIMIT 1
    `;

    if (dayRows.length === 0) return null;

    const dayId = dayRows[0].id;
    const taskRows = await this.sql<DbTaskRow[]>`
      SELECT id, program_day_id, user_id, subject_id, topic_id, type, title, target_questions, status, cancel_note, carried_from_task_id, carry_count, sort_order, completed_at::text, created_at::text
      FROM tasks
      WHERE user_id = ${userId}::uuid AND program_day_id = ${dayId}::uuid
      ORDER BY sort_order ASC
    `;

    const tasks = taskRows.map(mapTaskRow);
    return mapProgramDayRow(dayRows[0], tasks);
  }

  async getToday(userId: string, todayDate: string): Promise<PlannerTodayDto> {
    const day = await this.getProgramDayByDate(userId, todayDate);
    if (!day) {
      return {
        todayDate,
        programDay: null,
        pendingTasksCount: 0,
        completedTasksCount: 0,
        isBufferDay: false,
        isRestDay: false,
        isExamDay: false,
      };
    }

    const pendingTasksCount = day.tasks.filter((t) => t.status === "bekliyor").length;
    const completedTasksCount = day.tasks.filter((t) => t.status === "tamamlandi").length;

    return {
      todayDate,
      programDay: day,
      pendingTasksCount,
      completedTasksCount,
      isBufferDay: day.isBuffer,
      isRestDay: day.isRestDay,
      isExamDay: day.isExamDay,
    };
  }

  async setTaskStatus(
    userId: string,
    taskId: string,
    input: SetTaskStatusRequest,
  ): Promise<PlannerTaskDto> {
    const cancelNote = input.status === "iptal" ? input.cancelNote : null;

    const rows = await this.sql<DbTaskRow[]>`
      UPDATE tasks SET
        status = ${input.status},
        cancel_note = ${cancelNote},
        completed_at = CASE WHEN ${input.status} = 'tamamlandi' THEN NOW() ELSE NULL END
      WHERE id = ${taskId}::uuid AND user_id = ${userId}::uuid
      RETURNING id, program_day_id, user_id, subject_id, topic_id, type, title, target_questions, status, cancel_note, carried_from_task_id, carry_count, sort_order, completed_at::text, created_at::text
    `;

    if (rows.length === 0) {
      throw new Error("Görev bulunamadı.");
    }

    return mapTaskRow(rows[0]);
  }

  async declareRestDay(userId: string, programDayId: string): Promise<void> {
    return this.sql.begin(async (tx) => {
      const dayRows = await tx<{ id: string; day_number: number; is_rest_day: boolean }[]>`
        SELECT id, day_number, is_rest_day
        FROM program_days
        WHERE id = ${programDayId}::uuid AND user_id = ${userId}::uuid
        LIMIT 1
      `;

      if (dayRows.length === 0) throw new Error("Program günü bulunamadı.");
      const day = dayRows[0];
      if (day.is_rest_day) throw new Error("Bu gün zaten dinlenme günü olarak ilan edilmiş.");

      const nextDayRows = await tx<{ id: string }[]>`
        SELECT id
        FROM program_days
        WHERE user_id = ${userId}::uuid AND day_number = ${day.day_number + 1}
        LIMIT 1
      `;
      if (nextDayRows.length === 0) throw new Error("Ertesi gün program takviminde bulunamadı.");
      const nextDayId = nextDayRows[0].id;

      await tx`
        UPDATE program_days SET is_rest_day = true WHERE id = ${day.id}::uuid
      `;

      const pendingTasks = await tx<{
        id: string;
        subject_id: string | null;
        topic_id: string | null;
        type: string;
        title: string;
        target_questions: number | null;
        status: string;
        sort_order: number;
      }[]>`
        SELECT id, subject_id, topic_id, type, title, target_questions, status, sort_order
        FROM tasks
        WHERE program_day_id = ${day.id}::uuid AND user_id = ${userId}::uuid AND status = 'bekliyor'
      `;

      if (pendingTasks.length > 0) {
        for (const t of pendingTasks) {
          await tx`
            INSERT INTO tasks (
              user_id, program_day_id, subject_id, topic_id, type, title, target_questions, status, carried_from_task_id, carry_count, sort_order
            ) VALUES (
              ${userId}::uuid,
              ${nextDayId}::uuid,
              ${t.subject_id ? `${t.subject_id}::uuid` : null},
              ${t.topic_id ? `${t.topic_id}::uuid` : null},
              ${t.type},
              ${t.title},
              ${t.target_questions},
              'bekliyor',
              ${t.id}::uuid,
              0,
              ${t.sort_order}
            )
            ON CONFLICT (user_id, carried_from_task_id) WHERE carried_from_task_id IS NOT NULL DO NOTHING
          `;
        }

        const taskIds = pendingTasks.map((t) => t.id);
        await tx`
          UPDATE tasks SET status = 'devredildi'
          WHERE id = ANY(${taskIds}::uuid[]) AND user_id = ${userId}::uuid
        `;
      }
    });
  }

  async ensureProvisioned(
    userId: string,
    provisioningDate: string,
    contentProvider?: IPlannerContentProvider,
  ): Promise<EnsureProgramProvisionedResponse> {
    return this.sql.begin(async (tx) => {
      // Transaction advisory lock for concurrency serialization
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${'program-provisioning:' + userId}, 0))`;

      const [check] = await tx<{ programDaysCount: number }[]>`
        SELECT count(*)::int as "programDaysCount" FROM program_days WHERE user_id = ${userId}::uuid
      `;

      if (check && check.programDaysCount > 0) {
        return { status: "already_provisioned" };
      }

      const startDate = provisioningDate < PROGRAM_FIRST_DATE ? PROGRAM_FIRST_DATE : provisioningDate;
      if (startDate > EXAM_DATE) {
        return { status: "outside_exam_window" };
      }

      const slice: CanonicalMasterProgramDay[] = getProgramSlice(startDate);
      if (slice.length === 0) {
        return { status: "outside_exam_window" };
      }

      // 1. Insert program_days
      for (const d of slice) {
        await tx`
          INSERT INTO program_days (
            user_id, date, day_number, phase, is_buffer, is_exam_day, note
          ) VALUES (
            ${userId}::uuid,
            ${d.date}::date,
            ${d.dayNumber},
            ${d.phase},
            ${d.isBuffer},
            ${d.isExamDay},
            ${d.note}
          )
          ON CONFLICT (user_id, date) DO NOTHING
        `;
      }

      const insertedDays = await tx<{ id: string; date: string }[]>`
        SELECT id, date::text FROM program_days
        WHERE user_id = ${userId}::uuid AND date >= ${startDate}::date AND date <= ${EXAM_DATE}::date
      `;
      const dayIdByDate = new Map(insertedDays.map((d) => [d.date, d.id]));

      // 2. Insert tasks
      let tasksCreated = 0;
      for (const d of slice) {
        const dayId = dayIdByDate.get(d.date);
        if (!dayId) continue;

        for (const t of d.tasks) {
          let subjectId: string | null = null;
          let topicId: string | null = null;

          if (contentProvider && t.subjectName) {
            subjectId = await contentProvider.resolveSubjectId(t.subjectName);
            if (t.topicKey) {
              topicId = await contentProvider.resolveTopicId(t.subjectName, t.topicKey);
            }
          }

          await tx`
            INSERT INTO tasks (
              user_id, program_day_id, subject_id, topic_id, type, title, target_questions, sort_order
            ) VALUES (
              ${userId}::uuid,
              ${dayId}::uuid,
              ${subjectId ? `${subjectId}::uuid` : null},
              ${topicId ? `${topicId}::uuid` : null},
              ${t.type},
              ${t.title},
              ${t.targetQuestions},
              ${t.sortOrder}
            )
            ON CONFLICT (user_id, program_day_id, sort_order) WHERE carried_from_task_id IS NULL DO NOTHING
          `;
          tasksCreated++;
        }
      }

      return {
        status: "provisioned",
        daysCreated: slice.length,
        tasksCreated,
      };
    });
  }

  async carryOverPendingTasks(
    userId: string,
    closingDate: string,
    progressProvider: IPlannerProgressProvider,
    authToken?: string,
  ): Promise<number> {
    return this.sql.begin(async (tx) => {
      const dayRows = await tx<{ id: string; day_number: number }[]>`
        SELECT id, day_number FROM program_days
        WHERE user_id = ${userId}::uuid AND date = ${closingDate}::date
        LIMIT 1
      `;
      if (dayRows.length === 0) return 0;
      const day = dayRows[0];

      const nextDayRows = await tx<{ id: string }[]>`
        SELECT id FROM program_days
        WHERE user_id = ${userId}::uuid AND day_number = ${day.day_number + 1}
        LIMIT 1
      `;
      if (nextDayRows.length === 0) return 0;
      const nextDayId = nextDayRows[0].id;

      const pending = await tx<{
        id: string;
        subject_id: string | null;
        topic_id: string | null;
        type: string;
        title: string;
        target_questions: number | null;
        status: string;
        carry_count: number;
        sort_order: number;
      }[]>`
        SELECT id, subject_id, topic_id, type, title, target_questions, status, carry_count, sort_order
        FROM tasks
        WHERE program_day_id = ${day.id}::uuid AND user_id = ${userId}::uuid AND status = 'bekliyor'
      `;

      if (pending.length === 0) return 0;

      const soruCozumuTaskIds = pending
        .filter((t) => t.type === "soru_cozumu" && t.target_questions !== null)
        .map((t) => t.id);

      const questionCounts = soruCozumuTaskIds.length > 0
        ? await progressProvider.getBatchTaskQuestionCounts(userId, soruCozumuTaskIds, authToken)
        : new Map<string, number>();

      const carriedTaskIds: string[] = [];
      let carriedCount = 0;

      for (const t of pending) {
        const completedQuestions = questionCounts.get(t.id) ?? 0;

        const decision = decideTaskCarry({
          status: t.status as PlannerTaskStatus,
          type: t.type as PlannerTaskType,
          carryCount: Number(t.carry_count ?? 0),
          targetQuestions: t.target_questions !== null ? Number(t.target_questions) : null,
          completedQuestions,
        });

        if (decision.action === "carry") {
          carriedTaskIds.push(t.id);
          await tx`
            INSERT INTO tasks (
              user_id, program_day_id, subject_id, topic_id, type, title, target_questions, status, carried_from_task_id, carry_count, sort_order
            ) VALUES (
              ${userId}::uuid,
              ${nextDayId}::uuid,
              ${t.subject_id ? `${t.subject_id}::uuid` : null},
              ${t.topic_id ? `${t.topic_id}::uuid` : null},
              ${t.type},
              ${t.title},
              ${decision.targetQuestions},
              'bekliyor',
              ${t.id}::uuid,
              ${Number(t.carry_count ?? 0) + 1},
              ${t.sort_order}
            )
            ON CONFLICT (user_id, carried_from_task_id) WHERE carried_from_task_id IS NOT NULL DO NOTHING
          `;
          carriedCount++;
        }
      }

      if (carriedTaskIds.length > 0) {
        await tx`
          UPDATE tasks SET status = 'devredildi'
          WHERE id = ANY(${carriedTaskIds}::uuid[]) AND user_id = ${userId}::uuid
        `;
      }

      return carriedCount;
    });
  }

  async sealDay(userId: string, closingDate: string): Promise<boolean> {
    const result = await this.sql`
      UPDATE program_days SET closed_at = NOW()
      WHERE user_id = ${userId}::uuid AND date = ${closingDate}::date AND closed_at IS NULL
    `;
    return result.count > 0;
  }
}
