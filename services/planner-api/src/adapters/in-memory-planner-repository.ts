/**
 * @fileoverview In-Memory Planner Repository for fast hermetic unit & API testing.
 */

import { randomUUID } from "node:crypto";
import type {
  EnsureProgramProvisionedResponse,
  PlannerAppendTaskRequest,
  PlannerCarryBlockedTaskDto,
  PlannerDayMetricsInputDto,
  PlannerDayStateDto,
  PlannerPendingClosureDto,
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
  PlannerTodayDto,
  SetTaskStatusRequest,
} from "@kpss/contracts";
import { EXAM_DATE, PROGRAM_FIRST_DATE, getProgramSlice } from "@kpss/planner-program";
import type {
  IPlannerCurriculumProvider,
  IPlannerProgressProvider,
  IPlannerRepository,
} from "../domain/types.js";
import { decideTaskCarry, shouldMoveForRestDay } from "../domain/carryover.js";
import { PlannerDayTaskLimitError, remainingDayTaskCapacity } from "../domain/day-task-capacity.js";
import { resolveCanonicalRefs } from "../domain/curriculum-resolution.js";

export class InMemoryPlannerRepository implements IPlannerRepository {
  private readonly programDays = new Map<string, PlannerProgramDayDto>();
  private readonly tasks = new Map<string, PlannerTaskDto>();

  async getProgramOverview(userId: string): Promise<PlannerProgramOverviewDto> {
    const userDays = Array.from(this.programDays.values())
      .filter((d) => d.userId === userId)
      .sort((a, b) => a.dayNumber - b.dayNumber);

    const userTasks = Array.from(this.tasks.values()).filter((t) => t.userId === userId);

    const days = userDays.map((d) => {
      const dayTasks = userTasks.filter((t) => t.programDayId === d.id);
      const completedTasksCount = dayTasks.filter((t) => t.status === "tamamlandi").length;
      return {
        id: d.id,
        date: d.date,
        dayNumber: d.dayNumber,
        phase: d.phase,
        isBuffer: d.isBuffer,
        isExamDay: d.isExamDay,
        isRestDay: d.isRestDay,
        note: d.note,
        closedAt: d.closedAt,
        tasksCount: dayTasks.length,
        completedTasksCount,
      };
    });

    const completedDays = days.filter((d) => d.closedAt !== null || (d.tasksCount > 0 && d.tasksCount === d.completedTasksCount)).length;

    return {
      totalDays: days.length,
      completedDays,
      currentDayNumber: days[0]?.dayNumber ?? null,
      days,
    };
  }

  async getProgramDay(userId: string, dayNumber: number): Promise<PlannerProgramDayDto | null> {
    const day = Array.from(this.programDays.values()).find(
      (d) => d.userId === userId && d.dayNumber === dayNumber,
    );
    if (!day) return null;

    const dayTasks = Array.from(this.tasks.values())
      .filter((t) => t.userId === userId && t.programDayId === day.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    return {
      ...day,
      tasks: dayTasks,
    };
  }

  async getProgramDayByDate(userId: string, date: string): Promise<PlannerProgramDayDto | null> {
    const day = Array.from(this.programDays.values()).find(
      (d) => d.userId === userId && d.date === date,
    );
    if (!day) return null;

    const dayTasks = Array.from(this.tasks.values())
      .filter((t) => t.userId === userId && t.programDayId === day.id)
      .sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    return {
      ...day,
      tasks: dayTasks,
    };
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
    const task = this.tasks.get(taskId);
    if (!task || task.userId !== userId) {
      throw new Error("Görev bulunamadı.");
    }

    const updated: PlannerTaskDto = {
      ...task,
      status: input.status,
      cancelNote: input.status === "iptal" ? input.cancelNote : null,
      completedAt: input.status === "tamamlandi" ? new Date().toISOString() : null,
    };

    this.tasks.set(taskId, updated);
    return updated;
  }

  /** W4-L D6 — every task of the day, whatever its status. */
  private dayTaskCount(userId: string, programDayId: string): number {
    let n = 0;
    for (const t of this.tasks.values()) if (t.userId === userId && t.programDayId === programDayId) n++;
    return n;
  }

  async declareRestDay(userId: string, programDayId: string): Promise<void> {
    const day = this.programDays.get(programDayId);
    if (!day || day.userId !== userId) {
      throw new Error("Program günü bulunamadı.");
    }
    if (day.isRestDay) {
      throw new Error("Bu gün zaten dinlenme günü olarak ilan edilmiş.");
    }

    const nextDay = Array.from(this.programDays.values()).find(
      (d) => d.userId === userId && d.dayNumber === day.dayNumber + 1,
    );
    if (!nextDay) {
      throw new Error("Ertesi gün program takviminde bulunamadı.");
    }

    day.isRestDay = true;
    this.programDays.set(day.id, day);

    const pendingTasks = Array.from(this.tasks.values()).filter(
      (t) => t.userId === userId && t.programDayId === day.id && shouldMoveForRestDay(t.status),
    );
    // W4-L D6 — move only as many tasks as fit into the next day; the rest stay `bekliyor` here.
    let capacity = remainingDayTaskCapacity(this.dayTaskCount(userId, nextDay.id));

    for (const t of pendingTasks.sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : 1))) {
      if (capacity === 0) break;
      capacity--;
      t.status = "devredildi";
      this.tasks.set(t.id, t);

      const newId = randomUUID();
      const carriedTask: PlannerTaskDto = {
        id: newId,
        programDayId: nextDay.id,
        userId,
        subjectKey: t.subjectKey,
        topicKey: t.topicKey,
        type: t.type,
        title: t.title,
        targetQuestions: t.targetQuestions,
        status: "bekliyor",
        carriedFromTaskId: t.id,
        carryCount: 0,
        sortOrder: t.sortOrder,
        createdAt: new Date().toISOString(),
      };
      this.tasks.set(newId, carriedTask);
    }
  }

  async ensureProvisioned(
    userId: string,
    provisioningDate: string,
    curriculumProvider: IPlannerCurriculumProvider,
  ): Promise<EnsureProgramProvisionedResponse> {
    const existingDays = Array.from(this.programDays.values()).filter((d) => d.userId === userId);
    if (existingDays.length > 0) {
      return { status: "already_provisioned" };
    }

    const startDate = provisioningDate < PROGRAM_FIRST_DATE ? PROGRAM_FIRST_DATE : provisioningDate;
    if (startDate > EXAM_DATE) {
      return { status: "outside_exam_window" };
    }

    const slice = getProgramSlice(startDate);
    if (slice.length === 0) {
      return { status: "outside_exam_window" };
    }

    let daysCreated = 0;
    let tasksCreated = 0;

    for (const d of slice) {
      const dayId = randomUUID();
      const programDay: PlannerProgramDayDto = {
        id: dayId,
        userId,
        date: d.date,
        dayNumber: d.dayNumber,
        phase: d.phase,
        isBuffer: d.isBuffer,
        isExamDay: d.isExamDay,
        isRestDay: false,
        note: d.note,
        tasks: [],
      };
      this.programDays.set(dayId, programDay);
      daysCreated++;

      for (const t of d.tasks) {
        const taskId = randomUUID();
        const { subjectKey, topicKey } = resolveCanonicalRefs(curriculumProvider, t);

        const task: PlannerTaskDto = {
          id: taskId,
          programDayId: dayId,
          userId,
          subjectKey,
          topicKey,
          type: t.type,
          title: t.title,
          targetQuestions: t.targetQuestions,
          status: "bekliyor",
          carriedFromTaskId: null,
          carryCount: 0,
          sortOrder: t.sortOrder,
          createdAt: new Date().toISOString(),
        };
        this.tasks.set(taskId, task);
        tasksCreated++;
      }
    }

    return {
      status: "provisioned",
      daysCreated,
      tasksCreated,
    };
  }

  async carryOverPendingTasks(
    userId: string,
    closingDate: string,
    progressProvider: IPlannerProgressProvider,
    authToken?: string,
  ): Promise<number> {
    const day = Array.from(this.programDays.values()).find(
      (d) => d.userId === userId && d.date === closingDate,
    );
    if (!day) return 0;

    const nextDay = Array.from(this.programDays.values()).find(
      (d) => d.userId === userId && d.dayNumber === day.dayNumber + 1,
    );
    if (!nextDay) return 0;

    const pending = Array.from(this.tasks.values())
      .filter((t) => t.userId === userId && t.programDayId === day.id && t.status === "bekliyor")
      .sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : 1));
    // W4-L D6 — move only as many tasks as fit into the next day; the rest stay `bekliyor` in the closing day.
    let capacity = remainingDayTaskCapacity(this.dayTaskCount(userId, nextDay.id));

    let carriedCount = 0;
    for (const task of pending) {
      let completedQuestions = 0;
      if (task.type === "soru_cozumu") {
        completedQuestions = await progressProvider.getTaskQuestionCount(userId, task.id, authToken);
      }

      const decision = decideTaskCarry({
        status: task.status,
        type: task.type,
        carryCount: task.carryCount,
        targetQuestions: task.targetQuestions,
        completedQuestions,
      });

      if (decision.action === "carry") {
        if (capacity === 0) continue;
        capacity--;
        task.status = "devredildi";
        this.tasks.set(task.id, task);

        const newId = randomUUID();
        const carriedTask: PlannerTaskDto = {
          id: newId,
          programDayId: nextDay.id,
          userId,
          subjectKey: task.subjectKey,
          topicKey: task.topicKey,
          type: task.type,
          title: task.title,
          targetQuestions: decision.targetQuestions,
          status: "bekliyor",
          carriedFromTaskId: task.id,
          carryCount: task.carryCount + 1,
          sortOrder: task.sortOrder,
          createdAt: new Date().toISOString(),
        };
        this.tasks.set(newId, carriedTask);
        carriedCount++;
      }
    }

    return carriedCount;
  }

  async sealDay(userId: string, closingDate: string): Promise<boolean> {
    const day = Array.from(this.programDays.values()).find(
      (d) => d.userId === userId && d.date === closingDate,
    );
    if (!day) return false;
    day.closedAt = new Date().toISOString();
    this.programDays.set(day.id, day);
    return true;
  }

  async getPendingClosures(
    today: string,
    perUserLimit: number,
    totalLimit: number,
  ): Promise<PlannerPendingClosureDto[]> {
    const overdueByUser = new Map<string, string[]>();
    for (const d of this.programDays.values()) {
      if (d.date < today && d.closedAt == null) {
        const dates = overdueByUser.get(d.userId) ?? [];
        dates.push(d.date);
        overdueByUser.set(d.userId, dates);
      }
    }

    const windowed: { userId: string; closingDate: string; rn: number }[] = [];
    for (const [userId, dates] of overdueByUser) {
      dates.sort((a, b) => a.localeCompare(b));
      dates.forEach((closingDate, idx) => {
        if (idx < perUserLimit) windowed.push({ userId, closingDate, rn: idx + 1 });
      });
    }

    return windowed
      .sort((a, b) => a.rn - b.rn || a.closingDate.localeCompare(b.closingDate))
      .slice(0, totalLimit)
      .map(({ userId, closingDate }) => ({ userId, closingDate }));
  }

  private dayById(id: string): PlannerProgramDayDto | undefined {
    return this.programDays.get(id);
  }

  async reconcileTasks(
    userId: string,
    taskIds: string[],
    progressProvider: IPlannerProgressProvider,
    authToken?: string,
  ): Promise<PlannerReconcileTasksResponse> {
    const uniqueIds = [...new Set(taskIds.filter(Boolean))];
    const owned = uniqueIds
      .map((id) => this.tasks.get(id))
      .filter((t): t is PlannerTaskDto => !!t && t.userId === userId);

    const soruIds = owned
      .filter((t) => t.type === "soru_cozumu" && t.targetQuestions !== null)
      .map((t) => t.id);
    const counts = soruIds.length
      ? await progressProvider.getBatchTaskQuestionCounts(userId, soruIds, authToken)
      : new Map<string, number>();

    const reconciled: PlannerReconciledTaskDto[] = [];
    const affectedDates = new Set<string>();

    for (const t of owned) {
      let status = t.status;
      let changed = false;
      if (t.type === "soru_cozumu" && t.targetQuestions !== null) {
        const total = counts.get(t.id) ?? 0;
        const shouldComplete = total >= t.targetQuestions;
        if (shouldComplete && t.status !== "tamamlandi") {
          t.status = "tamamlandi";
          t.completedAt = new Date().toISOString();
          this.tasks.set(t.id, t);
          status = "tamamlandi";
          changed = true;
        } else if (!shouldComplete && t.status === "tamamlandi") {
          t.status = "bekliyor";
          t.completedAt = null;
          this.tasks.set(t.id, t);
          status = "bekliyor";
          changed = true;
        }
      }
      reconciled.push({ taskId: t.id, status, changed });
      if (changed) {
        const date = this.dayById(t.programDayId)?.date;
        if (date) affectedDates.add(date);
      }
    }

    return { reconciled, affectedDates: [...affectedDates] };
  }

  async getDayMetricsInput(userId: string, date: string): Promise<PlannerDayMetricsInputDto> {
    const day = Array.from(this.programDays.values()).find(
      (d) => d.userId === userId && d.date === date,
    );
    const dayTasks = day
      ? Array.from(this.tasks.values()).filter((t) => t.userId === userId && t.programDayId === day.id)
      : [];
    const programStarted = Array.from(this.programDays.values()).some((d) => d.userId === userId);

    return {
      date,
      exists: Boolean(day),
      tasksTotal: dayTasks.length,
      tasksCompleted: dayTasks.filter((t) => t.status === "tamamlandi").length,
      tasksCarried: dayTasks.filter((t) => t.carriedFromTaskId !== null).length,
      questionsTarget: dayTasks
        .filter((t) => t.type === "soru_cozumu" && t.targetQuestions !== null)
        .reduce((s, t) => s + (t.targetQuestions ?? 0), 0),
      programStarted,
      isBuffer: day ? day.isBuffer : false,
      isRestDay: day ? day.isRestDay : false,
      phase: day ? day.phase : null,
    };
  }

  async getRangeSummary(userId: string, from: string, to: string): Promise<PlannerRangeSummaryDto> {
    const dayIds = new Set(
      Array.from(this.programDays.values())
        .filter((d) => d.userId === userId && d.date >= from && d.date <= to)
        .map((d) => d.id),
    );
    const rangeTasks = Array.from(this.tasks.values()).filter(
      (t) => t.userId === userId && dayIds.has(t.programDayId),
    );
    const targetBySubjectKey: Record<string, number> = {};
    for (const t of rangeTasks) {
      if (t.type === "soru_cozumu" && t.targetQuestions !== null && t.subjectKey) {
        targetBySubjectKey[t.subjectKey] = (targetBySubjectKey[t.subjectKey] ?? 0) + t.targetQuestions;
      }
    }

    return {
      from,
      to,
      tasksTotal: rangeTasks.length,
      tasksCompleted: rangeTasks.filter((t) => t.status === "tamamlandi").length,
      tasksCarried: rangeTasks.filter((t) => t.carriedFromTaskId !== null).length,
      questionsTarget: rangeTasks
        .filter((t) => t.type === "soru_cozumu" && t.targetQuestions !== null)
        .reduce((s, t) => s + (t.targetQuestions ?? 0), 0),
      targetBySubjectKey,
    };
  }

  async getRangeTasks(userId: string, from: string, to: string): Promise<PlannerRangeTaskDto[]> {
    const dayByIdInRange = new Map(
      Array.from(this.programDays.values())
        .filter((d) => d.userId === userId && d.date >= from && d.date <= to)
        .map((d) => [d.id, d.date]),
    );
    return Array.from(this.tasks.values())
      .filter((t) => t.userId === userId && dayByIdInRange.has(t.programDayId))
      .map((t) => ({
        id: t.id,
        title: t.title,
        date: dayByIdInRange.get(t.programDayId)!,
        type: t.type,
        status: t.status,
        sortOrder: t.sortOrder,
      }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.sortOrder - b.sortOrder);
  }

  async getDayStates(userId: string, throughDate: string): Promise<PlannerDayStateDto[]> {
    return Array.from(this.programDays.values())
      .filter((d) => d.userId === userId && d.date <= throughDate)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => {
        const dayTasks = Array.from(this.tasks.values()).filter(
          (t) => t.userId === userId && t.programDayId === d.id,
        );
        return {
          date: d.date,
          isNeutral: d.isBuffer || d.isRestDay || d.phase === "sinav",
          hasCompletedTask: dayTasks.some((t) => t.status === "tamamlandi"),
        };
      });
  }

  async getCarryBlockedTasks(
    userId: string,
    progressProvider: IPlannerProgressProvider,
    authToken?: string,
  ): Promise<PlannerCarryBlockedTaskDto[]> {
    const candidates = Array.from(this.tasks.values()).filter(
      (t) => t.userId === userId && t.status === "bekliyor" && t.carryCount >= 2,
    );
    const soruIds = candidates
      .filter((t) => t.type === "soru_cozumu" && t.targetQuestions !== null)
      .map((t) => t.id);
    const counts = soruIds.length
      ? await progressProvider.getBatchTaskQuestionCounts(userId, soruIds, authToken)
      : new Map<string, number>();

    const blocked: PlannerCarryBlockedTaskDto[] = [];
    for (const t of candidates) {
      const decision = decideTaskCarry({
        status: "bekliyor",
        type: t.type,
        carryCount: t.carryCount,
        targetQuestions: t.targetQuestions,
        completedQuestions: counts.get(t.id) ?? 0,
      });
      if (decision.action === "carry_blocked") {
        blocked.push({
          id: t.id,
          title: t.title,
          type: t.type,
          subjectKey: t.subjectKey,
          topicKey: t.topicKey,
          carryCount: t.carryCount,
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
    const day = Array.from(this.programDays.values()).find(
      (d) => d.userId === userId && d.date === targetDate,
    );
    if (!day) throw new Error("Program günü bulunamadı.");

    const dayTasks = Array.from(this.tasks.values()).filter(
      (t) => t.userId === userId && t.programDayId === day.id,
    );

    if (input.dedupeByTitle) {
      const existing = dayTasks.find((t) => t.type === input.type && t.title === input.title);
      if (existing) return existing;
    }
    if (remainingDayTaskCapacity(dayTasks.length) === 0) throw new PlannerDayTaskLimitError(day.id); // W4-L D6
    const maxSort = dayTasks.reduce((m, t) => Math.max(m, t.sortOrder), 0);

    const id = randomUUID();
    const task: PlannerTaskDto = {
      id,
      programDayId: day.id,
      userId,
      subjectKey: input.subjectKey ?? null,
      topicKey: input.topicKey ?? null,
      type: input.type,
      title: input.title,
      targetQuestions: input.targetQuestions ?? null,
      status: "bekliyor" as PlannerTaskStatus,
      carriedFromTaskId: null,
      carryCount: 0,
      sortOrder: maxSort + 1,
      createdAt: new Date().toISOString(),
    };
    this.tasks.set(id, task);
    return task;
  }

  async exportProgram(userId: string): Promise<PlannerProgramExportDto> {
    const days = Array.from(this.programDays.values())
      .filter((d) => d.userId === userId)
      .sort((a, b) => a.dayNumber - b.dayNumber)
      .map((d) => ({
        ...d,
        tasks: Array.from(this.tasks.values())
          .filter((t) => t.userId === userId && t.programDayId === d.id)
          .sort((a, b) => a.sortOrder - b.sortOrder),
      }));
    return { userId, days };
  }

  async importProgram(
    userId: string,
    days: PlannerProgramDayDto[],
  ): Promise<PlannerProgramImportResponse> {
    let daysImported = 0;
    let tasksImported = 0;
    for (const d of days) {
      if (this.programDays.has(d.id)) continue;
      this.programDays.set(d.id, { ...d, userId, tasks: [] });
      daysImported++;
      for (const t of d.tasks) {
        if (this.tasks.has(t.id)) continue;
        this.tasks.set(t.id, { ...t, userId, programDayId: d.id });
        tasksImported++;
      }
    }
    return { daysImported, tasksImported };
  }

  clear(): void {
    this.programDays.clear();
    this.tasks.clear();
  }
}
