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
  PlannerDaySnapshotRequest,
  PlannerDaySnapshotResponse,
  SetTaskStatusRequest,
} from "@kpss/contracts";
import {
  PLANNER_DAY_SNAPSHOT_MAX_LIMIT,
  isPlannerDaySnapshotLimit,
  isPlannerDaySnapshotResponse,
} from "@kpss/contracts";
import {
  EXAM_DATE,
  PROGRAM_FIRST_DATE,
  getProgramSlice,
  type CanonicalMasterProgramDay,
} from "@kpss/planner-program";
import type {
  IPlannerCurriculumProvider,
  IPlannerDaySnapshotSource,
  IPlannerProgressProvider,
  IPlannerRepository,
  PlannerMutationOptions,
} from "../domain/types.js";
import { PLANNER_CAUSAL_STREAM } from "../domain/types.js";
import { decideTaskCarry } from "../domain/carryover.js";
import { PlannerDayTaskLimitError, PLANNER_DAY_TASK_LIMIT, remainingDayTaskCapacity } from "../domain/day-task-capacity.js";
import { resolveCanonicalRefs } from "../domain/curriculum-resolution.js";
import {
  PlannerDaySnapshotStaleError,
  decodePlannerDaySnapshotCursor,
  encodePlannerDaySnapshotCursor,
} from "../domain/planner-day-snapshot.js";
import { createRootPlannerEventContext, type PlannerEventContext } from "../events/event-write-context.js";
import { emitPlannerDayChanges } from "../events/planner-day-change-emitter.js";
import { emitPlannerFacts, type PlannerCarryInputs, type PlannerReconcileInputs } from "../events/planner-fact-emitter.js";
import {
  plannerDayStateFromRows,
  readPlannerTaskRowsByDay,
  type PlannerDayStateRow,
} from "../events/planner-day-state.js";
import { readPlannerStreamSequence } from "../events/planner-stream.js";
import type { LearnerStateEvidenceRow } from "@kpss/service-core";
import { createPlannerLearnerStateEvidenceSource } from "./learner-state-evidence.js";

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

/**
 * W4-L — the lineage a write stamps its `planner.day.changed` events with: the
 * caller's ingress lineage, or a genuine NEW root operation when there is none.
 */
function eventContextOf(options?: PlannerMutationOptions): PlannerEventContext {
  return options?.eventContext ?? createRootPlannerEventContext();
}

/**
 * W4-L D6 — lock a program day row for the rest of the transaction (so concurrent writers that add tasks to the
 * same day serialize) and return how many tasks it holds (every status — the event carries all of them).
 */
async function lockDayAndCountTasks(tx: postgres.TransactionSql, userId: string, programDayId: string): Promise<number> {
  await tx`SELECT id FROM program_days WHERE id = ${programDayId}::uuid AND user_id = ${userId}::uuid FOR UPDATE`;
  const [{ n }] = await tx<{ n: number }[]>`
    SELECT count(*)::int AS n FROM tasks WHERE program_day_id = ${programDayId}::uuid AND user_id = ${userId}::uuid
  `;
  return Number(n);
}

/**
 * W4-L D6 — the carry plan into a target day: which source tasks ALREADY have their carried copy there (they are
 * marked carried again without taking a slot — the idempotent re-run case) and how many new copies still fit.
 */
async function carryPlanInto(
  tx: postgres.TransactionSql,
  userId: string,
  targetDayId: string,
  sourceTaskIds: readonly string[],
): Promise<{ alreadyCarried: Set<string>; capacity: number }> {
  const capacity = remainingDayTaskCapacity(await lockDayAndCountTasks(tx, userId, targetDayId));
  if (sourceTaskIds.length === 0) return { alreadyCarried: new Set(), capacity };
  const copies = await tx<{ carried_from_task_id: string }[]>`
    SELECT carried_from_task_id::text AS carried_from_task_id FROM tasks
    WHERE program_day_id = ${targetDayId}::uuid AND user_id = ${userId}::uuid
      AND carried_from_task_id = ANY(${[...sourceTaskIds]}::uuid[])
  `;
  return { alreadyCarried: new Set(copies.map((c) => String(c.carried_from_task_id).toLowerCase())), capacity };
}

/**
 * Every WRITE below is ONE transaction that, after its row writes, emits exactly one
 * `planner.day.changed` v1 outbox row per DISTINCT program day it actually changed
 * (ascending `date`, gapless learner stream sequences — `emitPlannerDayChanges`).
 * A write that changes nothing emits nothing; a failed emission rolls the write back.
 *
 * W8-P (WAVE8_EXECUTION_BRIEF §2 T4): AFTER `emitPlannerDayChanges`, every writer also calls
 * `emitPlannerFacts` with exactly the rows its statements really wrote (collected from `RETURNING`;
 * an `ON CONFLICT DO NOTHING` that inserted nothing contributes nothing) and the decision inputs it
 * really used (`carryInput` on a carried source, `reconcileInput` on a reconciled task). One full-row
 * fact per written row on the learner's `planner_fact_stream`; behaviour, responses and the
 * `planner.day.changed` output are unchanged.
 */
export class PostgresPlannerRepository implements IPlannerRepository, IPlannerDaySnapshotSource {
  constructor(private readonly sql: postgres.Sql) {}

  /** W3-N1 — learner-state evidence (`migration.getLegacyLearnerStateEvidence` v1, owner `planner`). Labels only. */
  listLearnerStateEvidence(afterUserId: string | null, limit: number): Promise<readonly LearnerStateEvidenceRow[]> {
    return createPlannerLearnerStateEvidenceSource(this.sql).listLearnerStateEvidence(afterUserId, limit);
  }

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
      ORDER BY sort_order ASC, id ASC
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
      ORDER BY sort_order ASC, id ASC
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
    options?: PlannerMutationOptions,
  ): Promise<PlannerTaskDto> {
    const cancelNote = input.status === "iptal" ? input.cancelNote : null;
    const eventContext = eventContextOf(options);

    return this.sql.begin(async (tx) => {
      // Lock the task row and read its status BEFORE the write: the projected day
      // state only changes when the status does (cancel_note / completed_at are not
      // part of the planner.day.changed payload).
      const before = await tx<{ status: string }[]>`
        SELECT status FROM tasks
        WHERE id = ${taskId}::uuid AND user_id = ${userId}::uuid
        FOR UPDATE
      `;
      if (before.length === 0) {
        throw new Error("Görev bulunamadı.");
      }

      const rows = await tx<DbTaskRow[]>`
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

      const changedDays = before[0].status === rows[0].status ? [] : [rows[0].program_day_id];
      const events = await emitPlannerDayChanges(tx, { userId, programDayIds: changedDays, context: eventContext });
      // W8-P — the UPDATE wrote the row (even with an unchanged status): one task fact.
      await emitPlannerFacts(tx, { userId, cause: "task_status_set", taskIds: [rows[0].id], context: eventContext });
      options?.causal?.recordEvents(PLANNER_CAUSAL_STREAM, events);
      return mapTaskRow(rows[0]);
    });
  }

  async declareRestDay(userId: string, programDayId: string, options?: PlannerMutationOptions): Promise<void> {
    const eventContext = eventContextOf(options);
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

      // W8-P — the rows this write really wrote (RETURNING), for its facts.
      const writtenTaskIds: string[] = [];
      const writtenDays = await tx<{ id: string }[]>`
        UPDATE program_days SET is_rest_day = true WHERE id = ${day.id}::uuid
        RETURNING id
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
        ORDER BY sort_order ASC, id ASC
      `;

      // The day itself always changed (is_rest_day false -> true, and its carried tasks
      // become devredildi below); the next day only when a carried task was really inserted.
      const changedDays: string[] = [day.id];

      if (pendingTasks.length > 0) {
        // W4-L D6 — move only as many tasks as fit into the next day; the rest stay `bekliyor` here.
        const plan = await carryPlanInto(tx, userId, nextDayId, pendingTasks.map((t) => t.id));
        let capacity = plan.capacity;
        const carriedIds: string[] = [];
        for (const t of pendingTasks) {
          if (plan.alreadyCarried.has(String(t.id).toLowerCase())) {
            carriedIds.push(t.id);
            continue;
          }
          if (capacity === 0) continue;
          const inserted = await tx<{ id: string }[]>`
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
            RETURNING id
          `;
          if (inserted.length > 0) {
            changedDays.push(nextDayId);
            capacity--;
            writtenTaskIds.push(inserted[0].id);
          }
          carriedIds.push(t.id);
        }

        if (carriedIds.length > 0) {
          const marked = await tx<{ id: string }[]>`
            UPDATE tasks SET status = 'devredildi'
            WHERE id = ANY(${carriedIds}::uuid[]) AND user_id = ${userId}::uuid
            RETURNING id
          `;
          for (const m of marked) writtenTaskIds.push(m.id);
        }
      }

      const events = await emitPlannerDayChanges(tx, { userId, programDayIds: changedDays, context: eventContext });
      // W8-P — C19: the rest-day move reads no progress total, so its facts carry no recorded input.
      await emitPlannerFacts(tx, {
        userId,
        cause: "rest_day",
        taskIds: writtenTaskIds,
        programDayIds: writtenDays.map((d) => d.id),
        context: eventContext,
      });
      options?.causal?.recordEvents(PLANNER_CAUSAL_STREAM, events);
    });
  }

  async ensureProvisioned(
    userId: string,
    provisioningDate: string,
    curriculumProvider: IPlannerCurriculumProvider,
    options?: PlannerMutationOptions,
  ): Promise<EnsureProgramProvisionedResponse> {
    const eventContext = eventContextOf(options);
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

      // Every program day a row was really inserted for / into (ON CONFLICT DO NOTHING
      // inserts that inserted nothing do not count).
      const changedDays = new Set<string>();
      // W8-P — the rows really inserted (RETURNING), for their facts.
      const writtenDayIds: string[] = [];
      const writtenTaskIds: string[] = [];

      // 1. Insert program_days
      for (const d of slice) {
        const insertedDay = await tx<{ id: string }[]>`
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
          RETURNING id
        `;
        if (insertedDay.length > 0) {
          changedDays.add(insertedDay[0].id);
          writtenDayIds.push(insertedDay[0].id);
        }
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

          const insertedTask = await tx<{ id: string }[]>`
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
            RETURNING id
          `;
          if (insertedTask.length > 0) {
            changedDays.add(dayId);
            writtenTaskIds.push(insertedTask[0].id);
          }
          tasksCreated++;
        }
      }

      await emitPlannerDayChanges(tx, { userId, programDayIds: changedDays, context: eventContext });
      await emitPlannerFacts(tx, {
        userId,
        cause: "provisioned",
        taskIds: writtenTaskIds,
        programDayIds: writtenDayIds,
        context: eventContext,
      });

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
    options?: PlannerMutationOptions,
  ): Promise<number> {
    const eventContext = eventContextOf(options);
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
        ORDER BY sort_order ASC, id ASC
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
      const changedDays = new Set<string>();
      // W8-P — the rows really written (RETURNING) and the inputs `decideTaskCarry` really used per carried source.
      const writtenTaskIds: string[] = [];
      const carryInputs: PlannerCarryInputs = new Map();
      // W4-L D6 — move only as many tasks as fit into the next day; the rest stay `bekliyor` in the closing day.
      const plan = await carryPlanInto(tx, userId, nextDayId, pending.map((t) => t.id));
      let capacity = plan.capacity;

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
          carryInputs.set(String(t.id).toLowerCase(), {
            completedQuestions,
            carryCountBefore: Number(t.carry_count ?? 0),
            targetQuestionsBefore: t.target_questions !== null ? Number(t.target_questions) : null,
          });
          if (plan.alreadyCarried.has(String(t.id).toLowerCase())) {
            carriedTaskIds.push(t.id);
            carriedCount++;
            continue;
          }
          if (capacity === 0) continue;
          carriedTaskIds.push(t.id);
          const inserted = await tx<{ id: string }[]>`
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
            RETURNING id
          `;
          if (inserted.length > 0) {
            changedDays.add(nextDayId);
            capacity--;
            writtenTaskIds.push(inserted[0].id);
          }
          carriedCount++;
        }
      }

      if (carriedTaskIds.length > 0) {
        const marked = await tx<{ id: string }[]>`
          UPDATE tasks SET status = 'devredildi'
          WHERE id = ANY(${carriedTaskIds}::uuid[]) AND user_id = ${userId}::uuid AND status <> 'devredildi'
          RETURNING id
        `;
        if (marked.length > 0) changedDays.add(day.id);
        for (const m of marked) writtenTaskIds.push(m.id);
      }

      await emitPlannerDayChanges(tx, { userId, programDayIds: changedDays, context: eventContext });
      await emitPlannerFacts(tx, { userId, cause: "carryover", taskIds: writtenTaskIds, carryInputs, context: eventContext });
      return carriedCount;
    });
  }

  async sealDay(userId: string, closingDate: string, options?: PlannerMutationOptions): Promise<boolean> {
    const eventContext = eventContextOf(options);
    return this.sql.begin(async (tx) => {
      const rows = await tx<{ id: string }[]>`
        UPDATE program_days SET closed_at = NOW()
        WHERE user_id = ${userId}::uuid AND date = ${closingDate}::date AND closed_at IS NULL
        RETURNING id
      `;
      // An already-sealed (or absent) day changes nothing and emits nothing.
      await emitPlannerDayChanges(tx, { userId, programDayIds: rows.map((r) => r.id), context: eventContext });
      await emitPlannerFacts(tx, { userId, cause: "sealed", programDayIds: rows.map((r) => r.id), context: eventContext });
      return rows.length > 0;
    });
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
    options?: PlannerMutationOptions,
  ): Promise<PlannerReconcileTasksResponse> {
    const uniqueIds = [...new Set(taskIds.filter(Boolean))];
    if (uniqueIds.length === 0) return { reconciled: [], affectedDates: [] };
    const eventContext = eventContextOf(options);

    // Read + the authoritative Progress totals OUTSIDE the write transaction (no row
    // lock is held across the cross-service call) ...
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

    // ... then ONE write transaction whose status-guarded updates report exactly the
    // rows they changed; one planner.day.changed per changed program day.
    return this.sql.begin(async (tx) => {
      const reconciled: PlannerReconciledTaskDto[] = [];
      const affectedDates = new Set<string>();
      const changedDays = new Set<string>();
      // W8-P — the rows really updated (RETURNING) and the progress total the decision really used.
      const writtenTaskIds: string[] = [];
      const reconcileInputs: PlannerReconcileInputs = new Map();

      for (const r of rows) {
        let status = r.status as PlannerTaskStatus;
        let changed = false;

        if (r.type === "soru_cozumu" && r.target_questions !== null) {
          const total = counts.get(r.id) ?? 0;
          const shouldComplete = total >= Number(r.target_questions);
          if (shouldComplete && r.status !== "tamamlandi") {
            const updated = await tx<{ id: string; program_day_id: string }[]>`
              UPDATE tasks SET status = 'tamamlandi', completed_at = NOW()
              WHERE id = ${r.id}::uuid AND user_id = ${userId}::uuid AND status <> 'tamamlandi'
              RETURNING id, program_day_id
            `;
            status = "tamamlandi";
            if (updated.length > 0) {
              changed = true;
              changedDays.add(updated[0].program_day_id);
              writtenTaskIds.push(updated[0].id);
              reconcileInputs.set(String(updated[0].id).toLowerCase(), { progressTotal: total });
            }
          } else if (!shouldComplete && r.status === "tamamlandi") {
            const updated = await tx<{ id: string; program_day_id: string }[]>`
              UPDATE tasks SET status = 'bekliyor', completed_at = NULL
              WHERE id = ${r.id}::uuid AND user_id = ${userId}::uuid AND status = 'tamamlandi'
              RETURNING id, program_day_id
            `;
            if (updated.length > 0) {
              status = "bekliyor";
              changed = true;
              changedDays.add(updated[0].program_day_id);
              writtenTaskIds.push(updated[0].id);
              reconcileInputs.set(String(updated[0].id).toLowerCase(), { progressTotal: total });
            }
          }
        }

        reconciled.push({ taskId: r.id, status, changed });
        if (changed) affectedDates.add(r.date);
      }

      await emitPlannerDayChanges(tx, { userId, programDayIds: changedDays, context: eventContext });
      await emitPlannerFacts(tx, { userId, cause: "reconciled", taskIds: writtenTaskIds, reconcileInputs, context: eventContext });
      return { reconciled, affectedDates: [...affectedDates] };
    });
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
    options?: PlannerMutationOptions,
  ): Promise<PlannerTaskDto> {
    const targetDate = input.date ?? todayDate;
    const eventContext = eventContextOf(options);
    return this.sql.begin(async (tx) => {
      const [day] = await tx<{ id: string }[]>`
        SELECT id FROM program_days
        WHERE user_id = ${userId}::uuid AND date = ${targetDate}::date
        LIMIT 1
      `;
      if (!day) throw new Error("Program günü bulunamadı.");
      // W4-L D6 — lock the day (concurrent appends serialize) and count its tasks BEFORE any insert.
      const dayTaskCount = await lockDayAndCountTasks(tx, userId, day.id);

      if (input.dedupeByTitle) {
        const [existing] = await tx<DbTaskRow[]>`
          SELECT id, program_day_id, user_id, subject_key, topic_key, type, title, target_questions, status, cancel_note, carried_from_task_id, carry_count, sort_order, completed_at::text, created_at::text
          FROM tasks
          WHERE user_id = ${userId}::uuid AND program_day_id = ${day.id}::uuid
            AND type = ${input.type} AND title = ${input.title}
          LIMIT 1
        `;
        // A dedupe hit changes nothing and emits nothing.
        if (existing) return mapTaskRow(existing);
      }
      if (remainingDayTaskCapacity(dayTaskCount) === 0) {
        throw new PlannerDayTaskLimitError(String(day.id).toLowerCase());
      }

      const [{ max_sort: maxSort }] = await tx<{ max_sort: number }[]>`
        SELECT coalesce(max(sort_order), 0)::int as max_sort
        FROM tasks WHERE program_day_id = ${day.id}::uuid AND user_id = ${userId}::uuid
      `;

      const rows = await tx<DbTaskRow[]>`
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
      const events = await emitPlannerDayChanges(tx, { userId, programDayIds: [rows[0].program_day_id], context: eventContext });
      await emitPlannerFacts(tx, { userId, cause: "appended", taskIds: [rows[0].id], context: eventContext });
      // W4-R — the appended day's `planner.day.changed` is the command's causal position (a dedupe hit above emits and
      // records nothing).
      options?.causal?.recordEvents(PLANNER_CAUSAL_STREAM, events);
      return mapTaskRow(rows[0]);
    });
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
    options?: PlannerMutationOptions,
  ): Promise<PlannerProgramImportResponse> {
    const eventContext = eventContextOf(options);
    return this.sql.begin(async (tx) => {
      // Every program day a day row or a task row was really inserted for (ON CONFLICT
      // DO NOTHING inserts that inserted nothing do not count — a re-import emits nothing).
      const changedDays = new Set<string>();
      // W8-P — the rows really inserted (RETURNING), for their facts.
      const writtenDayIds: string[] = [];
      const writtenTaskIds: string[] = [];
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
        if (res.length > 0) {
          daysImported++;
          changedDays.add(String(res[0].id));
          writtenDayIds.push(String(res[0].id));
        }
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
          RETURNING id, program_day_id
        `;
        if (res.length > 0) {
          tasksImported++;
          changedDays.add(String(res[0].program_day_id));
          writtenTaskIds.push(String(res[0].id));
        }
      }

      // W4-L D6 — the route refused any payload day over the limit before this transaction opened; an import that
      // MERGES tasks into a day that already holds tasks could still push it past the limit: refuse it here, before
      // the event is materialized, so the whole import rolls back with a typed error (never an event-time failure).
      for (const programDayId of changedDays) {
        if ((await lockDayAndCountTasks(tx, userId, programDayId)) > PLANNER_DAY_TASK_LIMIT) {
          throw new PlannerDayTaskLimitError(String(programDayId).toLowerCase());
        }
      }

      await emitPlannerDayChanges(tx, { userId, programDayIds: changedDays, context: eventContext });
      await emitPlannerFacts(tx, {
        userId,
        cause: "imported",
        taskIds: writtenTaskIds,
        programDayIds: writtenDayIds,
        context: eventContext,
      });
      return { daysImported, tasksImported };
    });
  }

  // ============================================================================
  // W4-L — SOURCE SNAPSHOT (`planner.getDaySnapshot` v1, §R10)
  // ============================================================================

  async getDaySnapshot(request: PlannerDaySnapshotRequest): Promise<PlannerDaySnapshotResponse> {
    const userId = request.userId.toLowerCase();
    if (request.limit !== undefined && !isPlannerDaySnapshotLimit(request.limit)) {
      throw new Error("getDaySnapshot: limit must be an integer within the snapshot bounds");
    }
    const limit = request.limit ?? PLANNER_DAY_SNAPSHOT_MAX_LIMIT;
    // Strictly parse AND user-bind the cursor before touching the database.
    const cursor = request.cursor === undefined ? null : decodePlannerDaySnapshotCursor(request.cursor, userId);

    // Each page is ONE REPEATABLE READ READ ONLY transaction: the watermark W and the
    // page rows come from the SAME MVCC snapshot. The learner planner stream commits
    // atomically with every planner write, so every change visible here has sequence
    // <= W and every later one has sequence > W.
    return this.sql.begin("isolation level repeatable read read only", async (tx) => {
      const w = await readPlannerStreamSequence(tx, userId);
      if (cursor !== null && cursor.w !== w) {
        // The stream moved since the snapshot began: never stitch pages from different states.
        throw new PlannerDaySnapshotStaleError();
      }

      const dayRows =
        cursor === null
          ? await tx<PlannerDayStateRow[]>`
              SELECT id, user_id, date::text AS date, day_number, phase, is_buffer, is_rest_day, is_exam_day,
                     (closed_at IS NOT NULL) AS closed
              FROM program_days
              WHERE user_id = ${userId}::uuid
                AND date BETWEEN '0001-01-01'::date AND '9999-12-31'::date -- W4-L D8: representable days only
              ORDER BY date ASC
              LIMIT ${limit + 1}
            `
          : await tx<PlannerDayStateRow[]>`
              SELECT id, user_id, date::text AS date, day_number, phase, is_buffer, is_rest_day, is_exam_day,
                     (closed_at IS NOT NULL) AS closed
              FROM program_days
              WHERE user_id = ${userId}::uuid AND date > ${cursor.afterDate}::date
                AND date BETWEEN '0001-01-01'::date AND '9999-12-31'::date -- W4-L D8: representable days only
              ORDER BY date ASC
              LIMIT ${limit + 1}
            `;

      const pageRows = dayRows.slice(0, limit);
      const tasksByDay = await readPlannerTaskRowsByDay(
        tx,
        userId,
        pageRows.map((d) => d.id),
      );
      const days = pageRows.map((d) => plannerDayStateFromRows(d, tasksByDay.get(String(d.id).toLowerCase()) ?? []));
      const nextCursor =
        dayRows.length > limit ? encodePlannerDaySnapshotCursor({ userId, afterDate: days[days.length - 1].date, w }) : null;

      const response: PlannerDaySnapshotResponse = { userId, streamSequence: w, days, nextCursor };
      if (!isPlannerDaySnapshotResponse(response)) {
        // Fail closed — never emit a page the neutral contract cannot represent.
        throw new Error("getDaySnapshot: planner state is not representable under snapshot contract v1");
      }
      return response;
    });
  }
}
