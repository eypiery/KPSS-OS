/**
 * @fileoverview Ports and Interfaces for Planner Domain & Persistence.
 */

import type {
  EnsureProgramProvisionedResponse,
  PlannerAppendTaskRequest,
  PlannerCarryBlockedTaskDto,
  PlannerDayMetricsInputDto,
  PlannerDayStateDto,
  PlannerProgramDayDto,
  PlannerPendingClosureDto,
  PlannerProgramExportDto,
  PlannerProgramImportResponse,
  PlannerProgramOverviewDto,
  PlannerRangeSummaryDto,
  PlannerRangeTaskDto,
  PlannerReconcileTasksResponse,
  PlannerTaskDto,
  PlannerTodayDto,
  SetTaskStatusRequest,
} from "@kpss/contracts";

/**
 * Resolves the canonical program's subject/topic references to canonical
 * curriculum identity (stable string keys — never a database UUID). Backed by
 * the in-process @kpss/curriculum package; no network involved.
 */
export interface IPlannerCurriculumProvider {
  /** Canonical subject key for a canonical program subject name, or null if not canonical. */
  resolveSubjectKey(subjectName: string): string | null;
  /** True iff (subjectKey, topicKey) is a real canonical curriculum topic. */
  hasTopic(subjectKey: string, topicKey: string): boolean;
}

export interface IPlannerSettingsProvider {
  ensureDefaultSettings(authToken: string): Promise<void>;
}

export interface IPlannerProgressProvider {
  getTaskQuestionCount(userId: string, taskId: string, authToken?: string): Promise<number>;
  getBatchTaskQuestionCounts(userId: string, taskIds: string[], authToken?: string): Promise<Map<string, number>>;
}

export interface IPlannerRepository {
  getProgramOverview(userId: string): Promise<PlannerProgramOverviewDto>;
  getProgramDay(userId: string, dayNumber: number): Promise<PlannerProgramDayDto | null>;
  getProgramDayByDate(userId: string, date: string): Promise<PlannerProgramDayDto | null>;
  getToday(userId: string, todayDate: string): Promise<PlannerTodayDto>;
  setTaskStatus(userId: string, taskId: string, input: SetTaskStatusRequest): Promise<PlannerTaskDto>;
  declareRestDay(userId: string, programDayId: string): Promise<void>;
  ensureProvisioned(
    userId: string,
    provisioningDate: string,
    curriculumProvider: IPlannerCurriculumProvider,
  ): Promise<EnsureProgramProvisionedResponse>;
  carryOverPendingTasks(
    userId: string,
    closingDate: string,
    progressProvider: IPlannerProgressProvider,
    authToken?: string,
  ): Promise<number>;
  sealDay(userId: string, closingDate: string): Promise<boolean>;

  /**
   * Cross-user backlog discovery for the nightly closing: overdue
   * (`date < today`) program days still unsealed (`closed_at IS NULL`),
   * windowed `rn <= perUserLimit` per user (oldest first), then globally
   * capped at `totalLimit`, fair-ordered (rn asc, date asc). The only
   * repository method not scoped to a single user — used exclusively by the
   * service-authenticated nightly cron seam.
   */
  getPendingClosures(
    today: string,
    perUserLimit: number,
    totalLimit: number,
  ): Promise<PlannerPendingClosureDto[]>;

  /**
   * After a Progress study-session mutation, re-derive the automatic completion
   * state of the affected `soru_cozumu` tasks from authoritative question totals.
   */
  reconcileTasks(
    userId: string,
    taskIds: string[],
    progressProvider: IPlannerProgressProvider,
    authToken?: string,
  ): Promise<PlannerReconcileTasksResponse>;

  /** Planner-owned raw inputs for the daily_metrics resnapshot formula. */
  getDayMetricsInput(userId: string, date: string): Promise<PlannerDayMetricsInputDto>;

  /** Planner-owned per-day raw state (through `throughDate`) for the streak sub-formula. */
  getDayStates(userId: string, throughDate: string): Promise<PlannerDayStateDto[]>;

  /** Aggregate Planner-owned task counts over an inclusive date range. */
  getRangeSummary(userId: string, from: string, to: string): Promise<PlannerRangeSummaryDto>;

  /** Planner-owned task list over an inclusive date range (report loaders). */
  getRangeTasks(userId: string, from: string, to: string): Promise<PlannerRangeTaskDto[]>;

  /** Pending tasks the carry ceiling now blocks (decideTaskCarry -> carry_blocked). */
  getCarryBlockedTasks(
    userId: string,
    progressProvider: IPlannerProgressProvider,
    authToken?: string,
  ): Promise<PlannerCarryBlockedTaskDto[]>;

  /** Append a single Planner-owned task to a program day (default: today). */
  appendTask(userId: string, todayDate: string, input: PlannerAppendTaskRequest): Promise<PlannerTaskDto>;

  /** Full user-scoped snapshot for backup/export. */
  exportProgram(userId: string): Promise<PlannerProgramExportDto>;

  /** Transactional restore of a user-scoped snapshot (preserves ids + carry lineage). */
  importProgram(userId: string, days: PlannerProgramDayDto[]): Promise<PlannerProgramImportResponse>;
}
