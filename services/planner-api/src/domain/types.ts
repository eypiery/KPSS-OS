/**
 * @fileoverview Ports and Interfaces for Planner Domain & Persistence.
 */

import type {
  EnsureProgramProvisionedResponse,
  PlannerProgramDayDto,
  PlannerProgramOverviewDto,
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
}
