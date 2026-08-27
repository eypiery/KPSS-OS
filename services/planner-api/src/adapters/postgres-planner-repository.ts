/**
 * @fileoverview PostgreSQL implementation of Study Planner Repository.
 * Physical Isolation: Executes strictly against dedicated Study Planner PostgreSQL database.
 */

import type postgres from "postgres";
import type {
  EnsureProgramProvisionedResponse,
  PlannerAppendTaskRequest,
  PlannerCarryBlockedTaskDto,
  PlannerDayMetricsInputDto,
  PlannerDayStateDto,
  PlannerPendingClosureDto,
  PlannerPhase,
  PlannerProgramDayDto,
  PlannerProgramExportDto,
  PlannerProgramImportResponse,
  PlannerProgramOverviewDto,
  PlannerRangeSummaryDto,
  PlannerRangeTaskDto,
  PlannerReconcileTasksResponse,
  PlannerReconciledTaskDto,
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
  IPlannerCurriculumProvider,
  IPlannerProgressProvider,
  IPlannerRepository,
} from "../domain/types.js";
import { decideTaskCarry } from "../domain/carryover.js";
import { resolveCanonicalRefs } from "../domain/curriculum-resolution.js";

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
  subject_key: string | null;
  topic_key: string | null;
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
    subjectKey: row.subject_key,
    topicKey: row.topic_key,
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

export class PostgresPlannerRepository implements IPlannerRepository {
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
      SELECT id, program_day_id, user_id, subject_key, topic_key, type, title, target_questions, status, cancel_note, carried_from_task_id, carry_count, sort_order, completed_at::text, created_at::text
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
      SELECT id, program_day_id, user_id, subject_key, topic_key, type, title, target_questions, status, cancel_note, carried_from_task_id, carry_count, sort_order, completed_at::text, created_at::text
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
      RETURNING id, program_day_id, user_id, subject_key, topic_key, type, title, target_questions, status, cancel_note, carried_from_task_id, carry_count, sort_order, completed_at::text, created_at::text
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
        subject_key: string | null;
        topic_key: string | null;
        type: string;
        title: string;
        target_questions: number | null;
        status: string;
        sort_order: number;
      }[]>`
        SELECT id, subject_key, topic_key, type, title, target_questions, status, sort_order
        FROM tasks
        WHERE program_day_id = ${day.id}::uuid AND user_id = ${userId}::uuid AND status = 'bekliyor'
      `;

      if (pendingTasks.length > 0) {
        for (const t of pendingTasks) {
          await tx`
            INSERT INTO tasks (
              user_id, program_day_id, subject_key, topic_key, type, title, target_questions, status, carried_from_task_id, carry_count, sort_order
            ) VALUES (
              ${userId}::uuid,
              ${nextDayId}::uuid,
              ${t.subject_key},
              ${t.topic_key},
              ${t.type},
              ${t.title},
              ${t.target_questions},
              'bekliyor',
              ${t.id}::uuid,
              0,
              ${t.sort_order}
            )
            ON CONFLICT (user_id, carried_from_task_id, program_day_id) WHERE carried_from_task_id IS NOT NULL DO NOTHING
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
    curriculumProvider: IPlannerCurriculumProvider,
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
          const { subjectKey, topicKey } = resolveCanonicalRefs(curriculumProvider, t);

          await tx`
            INSERT INTO tasks (
              user_id, program_day_id, subject_key, topic_key, type, title, target_questions, sort_order
            ) VALUES (
              ${userId}::uuid,
              ${dayId}::uuid,
              ${subjectKey},
              ${topicKey},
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
        subject_key: string | null;
        topic_key: string | null;
        type: string;
        title: string;
        target_questions: number | null;
        status: string;
        carry_count: number;
        sort_order: number;
      }[]>`
        SELECT id, subject_key, topic_key, type, title, target_questions, status, carry_count, sort_order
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
              user_id, program_day_id, subject_key, topic_key, type, title, target_questions, status, carried_from_task_id, carry_count, sort_order
            ) VALUES (
              ${userId}::uuid,
              ${nextDayId}::uuid,
              ${t.subject_key},
              ${t.topic_key},
              ${t.type},
              ${t.title},
              ${decision.targetQuestions},
              'bekliyor',
              ${t.id}::uuid,
              ${Number(t.carry_count ?? 0) + 1},
              ${t.sort_order}
            )
            ON CONFLICT (user_id, carried_from_task_id, program_day_id) WHERE carried_from_task_id IS NOT NULL DO NOTHING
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
    const rows = await this.sql<{ id: string }[]>`
      UPDATE program_days SET closed_at = NOW()
      WHERE user_id = ${userId}::uuid AND date = ${closingDate}::date AND closed_at IS NULL
      RETURNING id
    `;
    return rows.length > 0;
  }

  async getPendingClosures(
    today: string,
    perUserLimit: number,
    totalLimit: number,
  ): Promise<PlannerPendingClosureDto[]> {
    const rows = await this.sql<{ userId: string; closingDate: string }[]>`
      WITH pending AS (
        SELECT
          user_id,
          date::text AS closing_date,
          row_number() OVER (PARTITION BY user_id ORDER BY date ASC) AS rn
        FROM program_days
        WHERE date < ${today}::date AND closed_at IS NULL
      )
      SELECT user_id AS "userId", closing_date AS "closingDate"
      FROM pending
      WHERE rn <= ${perUserLimit}
      ORDER BY rn ASC, closing_date ASC
      LIMIT ${totalLimit}
    `;
    return rows.map((r) => ({ userId: r.userId, closingDate: r.closingDate }));
  }

  async reconcileTasks(
    userId: string,
    taskIds: string[],
    progressProvider: IPlannerProgressProvider,
    authToken?: string,
  ): Promise<PlannerReconcileTasksResponse> {
    const uniqueIds = [...new Set(taskIds.filter(Boolean))];
    if (uniqueIds.length === 0) return { reconciled: [], affectedDates: [] };

    const rows = await this.sql<
      { id: string; status: string; type: string; target_questions: number | null; date: string }[]
    >`
      SELECT t.id, t.status, t.type, t.target_questions, d.date::text as date
      FROM tasks t
      JOIN program_days d ON d.id = t.program_day_id AND d.user_id = t.user_id
      WHERE t.user_id = ${userId}::uuid AND t.id = ANY(${uniqueIds}::uuid[])
    `;

    const soruIds = rows
      .filter((r) => r.type === "soru_cozumu" && r.target_questions !== null)
      .map((r) => r.id);
    const counts = soruIds.length
      ? await progressProvider.getBatchTaskQuestionCounts(userId, soruIds, authToken)
      : new Map<string, number>();

    const reconciled: PlannerReconciledTaskDto[] = [];
    const affectedDates = new Set<string>();

    for (const r of rows) {
      let status = r.status as PlannerTaskStatus;
      let changed = false;

      if (r.type === "soru_cozumu" && r.target_questions !== null) {
        const total = counts.get(r.id) ?? 0;
        const shouldComplete = total >= Number(r.target_questions);
        if (shouldComplete && r.status !== "tamamlandi") {
          await this.sql`
            UPDATE tasks SET status = 'tamamlandi', completed_at = NOW()
            WHERE id = ${r.id}::uuid AND user_id = ${userId}::uuid
          `;
          status = "tamamlandi";
          changed = true;
        } else if (!shouldComplete && r.status === "tamamlandi") {
          await this.sql`
            UPDATE tasks SET status = 'bekliyor', completed_at = NULL
            WHERE id = ${r.id}::uuid AND user_id = ${userId}::uuid
          `;
          status = "bekliyor";
          changed = true;
        }
      }

      reconciled.push({ taskId: r.id, status, changed });
      if (changed) affectedDates.add(r.date);
    }

    return { reconciled, affectedDates: [...affectedDates] };
  }

  async getDayMetricsInput(userId: string, date: string): Promise<PlannerDayMetricsInputDto> {
    const [day] = await this.sql<
      { is_buffer: boolean; is_rest_day: boolean; phase: string }[]
    >`
      SELECT is_buffer, is_rest_day, phase
      FROM program_days WHERE user_id = ${userId}::uuid AND date = ${date}::date
      LIMIT 1
    `;

    const [agg] = await this.sql<
      { tasks_total: number; tasks_completed: number; tasks_carried: number }[]
    >`
      SELECT
        count(*)::int as tasks_total,
        count(*) filter (where t.status = 'tamamlandi')::int as tasks_completed,
        count(*) filter (where t.carried_from_task_id is not null)::int as tasks_carried
      FROM tasks t
      JOIN program_days p ON p.id = t.program_day_id
      WHERE t.user_id = ${userId}::uuid AND p.date = ${date}::date
    `;

    const [{ started }] = await this.sql<{ started: boolean }[]>`
      SELECT EXISTS(SELECT 1 FROM program_days WHERE user_id = ${userId}::uuid) as started
    `;

    const [qt] = await this.sql<{ questions_target: number }[]>`
      SELECT coalesce(sum(t.target_questions) filter (where t.type = 'soru_cozumu'), 0)::int as questions_target
      FROM tasks t
      JOIN program_days p ON p.id = t.program_day_id
      WHERE t.user_id = ${userId}::uuid AND p.date = ${date}::date
    `;

    return {
      date,
      exists: Boolean(day),
      tasksTotal: Number(agg?.tasks_total ?? 0),
      tasksCompleted: Number(agg?.tasks_completed ?? 0),
      tasksCarried: Number(agg?.tasks_carried ?? 0),
      questionsTarget: Number(qt?.questions_target ?? 0),
      programStarted: Boolean(started),
      isBuffer: day ? Boolean(day.is_buffer) : false,
      isRestDay: day ? Boolean(day.is_rest_day) : false,
      phase: day ? (day.phase as PlannerPhase) : null,
    };
  }

  async getDayStates(userId: string, throughDate: string): Promise<PlannerDayStateDto[]> {
    const rows = await this.sql<
      { date: string; is_neutral: boolean; has_completed: boolean }[]
    >`
      SELECT
        p.date::text as date,
        (p.is_buffer OR p.is_rest_day OR p.phase = 'sinav') as is_neutral,
        EXISTS(
          SELECT 1 FROM tasks t
          WHERE t.program_day_id = p.id AND t.user_id = p.user_id AND t.status = 'tamamlandi'
        ) as has_completed
      FROM program_days p
      WHERE p.user_id = ${userId}::uuid AND p.date <= ${throughDate}::date
      ORDER BY p.date ASC
    `;
    return rows.map((r) => ({
      date: r.date,
      isNeutral: Boolean(r.is_neutral),
      hasCompletedTask: Boolean(r.has_completed),
    }));
  }

  async getRangeSummary(userId: string, from: string, to: string): Promise<PlannerRangeSummaryDto> {
    const [row] = await this.sql<
      {
        tasks_total: number;
        tasks_completed: number;
        tasks_carried: number;
        questions_target: number;
      }[]
    >`
      SELECT
        count(*)::int as tasks_total,
        count(*) filter (where t.status = 'tamamlandi')::int as tasks_completed,
        count(*) filter (where t.carried_from_task_id is not null)::int as tasks_carried,
        coalesce(sum(t.target_questions) filter (where t.type = 'soru_cozumu'), 0)::int as questions_target
      FROM tasks t
      JOIN program_days p ON p.id = t.program_day_id
      WHERE t.user_id = ${userId}::uuid AND p.date >= ${from}::date AND p.date <= ${to}::date
    `;

    const bySubject = await this.sql<{ subject_key: string; target: number }[]>`
      SELECT t.subject_key, coalesce(sum(t.target_questions), 0)::int as target
      FROM tasks t
      JOIN program_days p ON p.id = t.program_day_id
      WHERE t.user_id = ${userId}::uuid AND t.type = 'soru_cozumu' AND t.subject_key IS NOT NULL
        AND p.date >= ${from}::date AND p.date <= ${to}::date
      GROUP BY t.subject_key
    `;
    const targetBySubjectKey: Record<string, number> = {};
    for (const r of bySubject) targetBySubjectKey[r.subject_key] = Number(r.target);

    return {
      from,
      to,
      tasksTotal: Number(row?.tasks_total ?? 0),
      tasksCompleted: Number(row?.tasks_completed ?? 0),
      tasksCarried: Number(row?.tasks_carried ?? 0),
      questionsTarget: Number(row?.questions_target ?? 0),
      targetBySubjectKey,
    };
  }

  async getRangeTasks(userId: string, from: string, to: string): Promise<PlannerRangeTaskDto[]> {
    const rows = await this.sql<
      { id: string; title: string; date: string; type: string; status: string; sort_order: number }[]
    >`
      SELECT t.id, t.title, p.date::text as date, t.type, t.status, t.sort_order
      FROM tasks t
      JOIN program_days p ON p.id = t.program_day_id
      WHERE t.user_id = ${userId}::uuid AND p.date >= ${from}::date AND p.date <= ${to}::date
      ORDER BY p.date ASC, t.sort_order ASC
    `;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      date: r.date,
      type: r.type as PlannerTaskType,
      status: r.status as PlannerTaskStatus,
      sortOrder: Number(r.sort_order),
    }));
  }

  async getCarryBlockedTasks(
    userId: string,
    progressProvider: IPlannerProgressProvider,
    authToken?: string,
  ): Promise<PlannerCarryBlockedTaskDto[]> {
    const rows = await this.sql<
      {
        id: string;
        title: string;
        type: string;
        subject_key: string | null;
        topic_key: string | null;
        target_questions: number | null;
        carry_count: number;
      }[]
    >`
      SELECT id, title, type, subject_key, topic_key, target_questions, carry_count
      FROM tasks
      WHERE user_id = ${userId}::uuid AND status = 'bekliyor' AND carry_count >= 2
    `;

    const soruIds = rows
      .filter((r) => r.type === "soru_cozumu" && r.target_questions !== null)
      .map((r) => r.id);
    const counts = soruIds.length
      ? await progressProvider.getBatchTaskQuestionCounts(userId, soruIds, authToken)
      : new Map<string, number>();

    const blocked: PlannerCarryBlockedTaskDto[] = [];
    for (const r of rows) {
      const decision = decideTaskCarry({
        status: "bekliyor",
        type: r.type as PlannerTaskType,
        carryCount: Number(r.carry_count),
        targetQuestions: r.target_questions !== null ? Number(r.target_questions) : null,
        completedQuestions: counts.get(r.id) ?? 0,
      });
      if (decision.action === "carry_blocked") {
        blocked.push({
          id: r.id,
          title: r.title,
          type: r.type as PlannerTaskType,
          subjectKey: r.subject_key,
          topicKey: r.topic_key,
          carryCount: Number(r.carry_count),
        });
      }
    }
    return blocked;
  }

  async appendTask(
    userId: string,
    todayDate: string,
    input: PlannerAppendTaskRequest,
  ): Promise<PlannerTaskDto> {
    const targetDate = input.date ?? todayDate;
    const [day] = await this.sql<{ id: string }[]>`
      SELECT id FROM program_days
      WHERE user_id = ${userId}::uuid AND date = ${targetDate}::date
      LIMIT 1
    `;
    if (!day) throw new Error("Program günü bulunamadı.");

    if (input.dedupeByTitle) {
      const [existing] = await this.sql<DbTaskRow[]>`
        SELECT id, program_day_id, user_id, subject_key, topic_key, type, title, target_questions, status, cancel_note, carried_from_task_id, carry_count, sort_order, completed_at::text, created_at::text
        FROM tasks
        WHERE user_id = ${userId}::uuid AND program_day_id = ${day.id}::uuid
          AND type = ${input.type} AND title = ${input.title}
        LIMIT 1
      `;
      if (existing) return mapTaskRow(existing);
    }

    const [{ max_sort: maxSort }] = await this.sql<{ max_sort: number }[]>`
      SELECT coalesce(max(sort_order), 0)::int as max_sort
      FROM tasks WHERE program_day_id = ${day.id}::uuid AND user_id = ${userId}::uuid
    `;

    const rows = await this.sql<DbTaskRow[]>`
      INSERT INTO tasks (
        user_id, program_day_id, subject_key, topic_key, type, title, target_questions, sort_order
      ) VALUES (
        ${userId}::uuid,
        ${day.id}::uuid,
        ${input.subjectKey ?? null},
        ${input.topicKey ?? null},
        ${input.type},
        ${input.title},
        ${input.targetQuestions ?? null},
        ${Number(maxSort ?? 0) + 1}
      )
      RETURNING id, program_day_id, user_id, subject_key, topic_key, type, title, target_questions, status, cancel_note, carried_from_task_id, carry_count, sort_order, completed_at::text, created_at::text
    `;
    return mapTaskRow(rows[0]);
  }

  async exportProgram(userId: string): Promise<PlannerProgramExportDto> {
    const dayRows = await this.sql<DbProgramDayRow[]>`
      SELECT id, user_id, date::text, day_number, phase, is_buffer, is_exam_day, is_rest_day, note, closed_at::text
      FROM program_days WHERE user_id = ${userId}::uuid ORDER BY day_number ASC
    `;
    const taskRows = await this.sql<DbTaskRow[]>`
      SELECT id, program_day_id, user_id, subject_key, topic_key, type, title, target_questions, status, cancel_note, carried_from_task_id, carry_count, sort_order, completed_at::text, created_at::text
      FROM tasks WHERE user_id = ${userId}::uuid ORDER BY sort_order ASC
    `;

    const tasksByDay = new Map<string, PlannerTaskDto[]>();
    for (const t of taskRows) {
      const list = tasksByDay.get(t.program_day_id) ?? [];
      list.push(mapTaskRow(t));
      tasksByDay.set(t.program_day_id, list);
    }

    return {
      userId,
      days: dayRows.map((d) => mapProgramDayRow(d, tasksByDay.get(d.id) ?? [])),
    };
  }

  async importProgram(
    userId: string,
    days: PlannerProgramDayDto[],
  ): Promise<PlannerProgramImportResponse> {
    return this.sql.begin(async (tx) => {
      let daysImported = 0;
      for (const d of days) {
        const res = await tx`
          INSERT INTO program_days (
            id, user_id, date, day_number, phase, is_buffer, is_exam_day, is_rest_day, note, closed_at
          ) VALUES (
            ${d.id}::uuid, ${userId}::uuid, ${d.date}::date, ${d.dayNumber}, ${d.phase},
            ${d.isBuffer}, ${d.isExamDay}, ${d.isRestDay}, ${d.note ?? null}, ${d.closedAt ?? null}
          )
          ON CONFLICT (id) DO NOTHING
          RETURNING id
        `;
        if (res.length > 0) daysImported++;
      }

      const allTasks = days.flatMap((d) => d.tasks.map((t) => ({ ...t, programDayId: d.id })));
      const initial = allTasks.filter((t) => !t.carriedFromTaskId);
      const carried = allTasks
        .filter((t) => t.carriedFromTaskId)
        .sort((a, b) => a.carryCount - b.carryCount);

      let tasksImported = 0;
      for (const t of [...initial, ...carried]) {
        const res = await tx`
          INSERT INTO tasks (
            id, user_id, program_day_id, subject_key, topic_key, type, title, target_questions,
            status, cancel_note, carried_from_task_id, carry_count, sort_order, completed_at
          ) VALUES (
            ${t.id}::uuid, ${userId}::uuid, ${t.programDayId}::uuid, ${t.subjectKey ?? null},
            ${t.topicKey ?? null}, ${t.type}, ${t.title}, ${t.targetQuestions ?? null},
            ${t.status}, ${t.cancelNote ?? null}, ${t.carriedFromTaskId ?? null},
            ${t.carryCount}, ${t.sortOrder}, ${t.completedAt ?? null}
          )
          ON CONFLICT (id) DO NOTHING
          RETURNING id
        `;
        if (res.length > 0) tasksImported++;
      }

      return { daysImported, tasksImported };
    });
  }
}
