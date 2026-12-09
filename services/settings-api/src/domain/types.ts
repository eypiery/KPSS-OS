/**
 * @fileoverview Domain Ports and Repository Interfaces for Settings Service.
 * Isolates persistence and external dependencies from domain logic.
 *
 * W11-P (WAVE11 D-W11-1): the nightly-scheduler refresh markers are NOT part of
 * the Settings (Preferences) aggregate. They live in a separate scheduler-state
 * store (`SettingsRefreshSchedule`, persisted in `settings_refresh_schedule`),
 * reached through `ISettingsRepository.refreshSchedule`. This is an explicit
 * compatibility window (§M4 #12): entry Wave 11; exit when a dispatcher exists
 * and owns the rotation state; retirement owner = the future dispatcher slice
 * (TBD). Wire shapes (internal routes, `SettingsBackupDto`,
 * `SettingsImportRequest`) are unchanged.
 */

import type {
  CreateDefaultSettingsRequest,
  SettingsBackupDto,
  SettingsImportRequest,
  SettingsRefreshCandidatesRequest,
  UpdateSettingsRequest,
  UserSettingsDto,
} from "@kpss/contracts";

export interface SubjectWeight {
  id: string;
  name: string;
  examQuestionCount: number;
}

export interface ISettingsContentProvider {
  getSubjectWeights(): Promise<SubjectWeight[]>;
}

/**
 * Nightly bounded/fair refresh scheduler markers (the wire shape of
 * `GET /v1/internal/settings/refresh-markers` and of the backup envelope).
 * `lastRefreshAttemptAt` answers "when was this user last attempted" (fairness
 * rotation), `lastRefreshDate` answers "when did a refresh last succeed" (daily
 * floor).
 */
export interface SettingsRefreshMarkers {
  lastRefreshDate: string | null;
  lastRefreshAttemptAt: string | null;
}

/**
 * Scheduler state of one user, held outside the Settings aggregate (W11-P).
 * A schedule exists only for a provisioned user (a user with a settings row);
 * a provisioned user without stored scheduler state reads as all-null markers.
 */
export interface SettingsRefreshSchedule extends SettingsRefreshMarkers {
  userId: string;
}

/** Scheduler-state store (compatibility window, D-W11-1). */
export interface ISettingsRefreshScheduleRepository {
  /**
   * Read the refresh markers for one user (null when the user has no settings
   * row). User-bound — never a cross-user scan.
   */
  getRefreshMarkers(userId: string): Promise<SettingsRefreshMarkers | null>;

  /** Stamp the attempt marker = now() for one provisioned user (no-op otherwise). */
  markRefreshAttempt(userId: string): Promise<void>;

  /**
   * Stamp the success marker = `date` for one provisioned user (no-op otherwise).
   * `date` is a YYYY-MM-DD Europe/Istanbul calendar date computed by the caller.
   */
  markRefreshSuccess(userId: string, date: string): Promise<void>;

  /**
   * Bounded/fair nightly refresh-candidate selection over provisioned users.
   * Preserves the exact CTE semantics of the former Core query: priority quota
   * `least(priorityLimit, totalLimit)` filled first from the passed
   * `priorityUserIds` pool, ordered by attempt marker ASC NULLS FIRST, user id
   * ASC; the rest filled from users who are either still in the priority pool
   * or floor-due (success marker null or < today).
   */
  getRefreshCandidates(input: SettingsRefreshCandidatesRequest): Promise<string[]>;
}

/**
 * Settings (Preferences) aggregate repository. The aggregate itself
 * (`UserSettingsDto`) carries no scheduler markers; backup export/import
 * compose the aggregate with the separate `refreshSchedule` store so the
 * backup envelope stays byte-compatible (SETTINGS-CUTOVER-A, D-W11-16).
 */
export interface ISettingsRepository {
  getSettings(userId: string): Promise<UserSettingsDto | null>;
  updateSettings(userId: string, input: UpdateSettingsRequest): Promise<UserSettingsDto>;
  createDefaultSettings(userId: string, input?: CreateDefaultSettingsRequest): Promise<UserSettingsDto>;

  /** Full user-scoped settings slice + scheduler markers for backup (null when unprovisioned). */
  exportSettings(userId: string): Promise<SettingsBackupDto | null>;

  /**
   * Transactional restore of all user-facing fields and the scheduler markers.
   * Always binds `user_id` to the caller.
   */
  importSettings(userId: string, input: SettingsImportRequest): Promise<SettingsBackupDto>;

  /** The separate scheduler-state store used by the internal refresh routes. */
  readonly refreshSchedule: ISettingsRefreshScheduleRepository;
}
