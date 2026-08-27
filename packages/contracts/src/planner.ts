/**
 * @fileoverview Data Transfer Objects (DTOs) and contracts for KPSS-OS Study Planner Service.
 * Strict boundary: zero database schemas, zero secrets, zero server actions.
 */

import type { HealthStatus } from "./game.js";

export type PlannerTaskType =
  | "konu_calisma"
  | "soru_cozumu"
  | "tekrar"
  | "deneme"
  | "deneme_analizi"
  | "yanlis_analizi";

export type PlannerTaskStatus = "bekliyor" | "tamamlandi" | "devredildi" | "iptal";

export type PlannerPhase = "temel" | "gelisim" | "deneme" | "taper" | "sinav";

export interface PlannerTaskDto {
  id: string;
  programDayId: string;
  userId: string;
  /** Canonical curriculum subject key (@kpss/curriculum), e.g. "turkce". Null when the task has no subject. */
  subjectKey: string | null;
  /** Canonical curriculum topic key, scoped by subjectKey, e.g. "sozcukte-anlam". Null when the task has no topic. */
  topicKey: string | null;
  type: PlannerTaskType;
  title: string;
  targetQuestions: number | null;
  status: PlannerTaskStatus;
  cancelNote?: string | null;
  carriedFromTaskId?: string | null;
  carryCount: number;
  sortOrder: number;
  completedAt?: string | null;
  createdAt?: string;
}

export interface PlannerProgramDayDto {
  id: string;
  userId: string;
  date: string;
  dayNumber: number;
  phase: PlannerPhase;
  isBuffer: boolean;
  isExamDay: boolean;
  isRestDay: boolean;
  note?: string | null;
  closedAt?: string | null;
  tasks: PlannerTaskDto[];
}

export interface PlannerProgramOverviewDayDto {
  id: string;
  date: string;
  dayNumber: number;
  phase: PlannerPhase;
  isBuffer: boolean;
  isExamDay: boolean;
  isRestDay: boolean;
  note?: string | null;
  closedAt?: string | null;
  tasksCount: number;
  completedTasksCount: number;
}

export interface PlannerProgramOverviewDto {
  totalDays: number;
  completedDays: number;
  currentDayNumber: number | null;
  days: PlannerProgramOverviewDayDto[];
}

export interface PlannerTodayDto {
  todayDate: string; // Europe/Istanbul date (YYYY-MM-DD)
  programDay: PlannerProgramDayDto | null;
  pendingTasksCount: number;
  completedTasksCount: number;
  isBufferDay: boolean;
  isRestDay: boolean;
  isExamDay: boolean;
}

export type SetTaskStatusRequest =
  | { status: "tamamlandi" }
  | { status: "bekliyor" }
  | { status: "iptal"; cancelNote: string };

export interface DeclareRestDayRequest {
  programDayId: string;
}

export type ProvisioningStatus =
  | "provisioned"
  | "already_provisioned"
  | "existing_program_preserved"
  | "outside_exam_window";

export interface EnsureProgramProvisionedRequest {
  provisioningDate?: string;
}

export interface EnsureProgramProvisionedResponse {
  status: ProvisioningStatus;
  daysCreated?: number;
  tasksCreated?: number;
}

export interface PlannerMetaDto {
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  canonicalProgram: {
    totalDays: number;
    totalTasks: number;
    firstDate: string;
    examDate: string;
  };
  capabilities: {
    programOverview: boolean;
    dayDetail: boolean;
    todayFocus: boolean;
    taskManagement: boolean;
    restDayDeclaration: boolean;
    programProvisioning: boolean;
    taskCarryover: boolean;
  };
}

export interface PlannerHealthResponse {
  status: HealthStatus;
  service: string;
  version: string;
  timestamp: string;
  details?: Record<string, unknown>;
}

// ============================================================================
// PLANNER-CUTOVER-A — application traffic contracts
// ============================================================================

/**
 * Reconcile the automatic completion state of `soru_cozumu` tasks after a
 * Progress study-session mutation. Planner is the authority for the
 * `bekliyor` <-> `tamamlandi` transition; it consults its own Progress provider
 * for authoritative question totals.
 */
export interface PlannerReconcileTasksRequest {
  taskIds: string[];
}

export interface PlannerReconciledTaskDto {
  taskId: string;
  status: PlannerTaskStatus;
  changed: boolean;
}

export interface PlannerReconcileTasksResponse {
  reconciled: PlannerReconciledTaskDto[];
  affectedDates: string[];
}

/**
 * Planner-owned raw inputs for the (temporary, Core-persisted) daily_metrics
 * resnapshot formula. Contains ONLY Planner state — no derived/Progress/SR/streak
 * concepts.
 */
export interface PlannerDayMetricsInputDto {
  date: string;
  exists: boolean;
  tasksTotal: number;
  tasksCompleted: number;
  tasksCarried: number;
  questionsTarget: number;
  programStarted: boolean;
  isBuffer: boolean;
  isRestDay: boolean;
  phase: PlannerPhase | null;
}

export interface PlannerRangeSummaryDto {
  from: string;
  to: string;
  tasksTotal: number;
  tasksCompleted: number;
  tasksCarried: number;
  questionsTarget: number;
  /** soru_cozumu target-question totals keyed by canonical curriculum subjectKey. */
  targetBySubjectKey: Record<string, number>;
}

export interface PlannerRangeTaskDto {
  id: string;
  title: string;
  date: string;
  type: PlannerTaskType;
  status: PlannerTaskStatus;
  sortOrder: number;
}

export interface PlannerRangeTasksResponse {
  tasks: PlannerRangeTaskDto[];
}

/**
 * Planner-owned per-day raw state the streak sub-formula needs, for every program
 * day up to and including a target date. Still raw state — the streak formula
 * itself stays in Core.
 */
export interface PlannerDayStateDto {
  date: string;
  isNeutral: boolean;
  hasCompletedTask: boolean;
}

export interface PlannerDayStatesResponse {
  states: PlannerDayStateDto[];
}

export interface PlannerAppendTaskRequest {
  type: PlannerTaskType;
  title: string;
  subjectKey?: string | null;
  topicKey?: string | null;
  targetQuestions?: number | null;
  date?: string;
  /** When true, return an existing same-(type,title) task on the day instead of inserting a duplicate. */
  dedupeByTitle?: boolean;
}

export interface PlannerCarryBlockedTaskDto {
  id: string;
  title: string;
  type: PlannerTaskType;
  subjectKey: string | null;
  topicKey: string | null;
  carryCount: number;
}

export interface PlannerCarryBlockedTasksResponse {
  tasks: PlannerCarryBlockedTaskDto[];
}

export interface PlannerProgramExportDto {
  userId: string;
  days: PlannerProgramDayDto[];
}

export interface PlannerProgramImportRequest {
  days: PlannerProgramDayDto[];
}

export interface PlannerProgramImportResponse {
  daysImported: number;
  tasksImported: number;
}

/**
 * One overdue, still-unsealed program day for the nightly closing backlog.
 * Cross-user: the nightly cron discovers work through this Planner-owned seam
 * instead of scanning Core `program_days` directly.
 */
export interface PlannerPendingClosureDto {
  userId: string;
  closingDate: string;
}

export interface PlannerPendingClosuresResponse {
  items: PlannerPendingClosureDto[];
}
