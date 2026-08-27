/**
 * @fileoverview Domain Ports and Repository Interfaces for Settings Service.
 * Isolates persistence and external dependencies from domain logic.
 */

import type {
  CreateDefaultSettingsRequest,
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
 * Nightly bounded/fair refresh scheduler markers. Settings-owned raw state:
 * `lastRefreshAttemptAt` answers "when was this user last attempted" (fairness
 * rotation), `lastRefreshDate` answers "when did a refresh last succeed" (daily
 * floor). Kept here, never moved to Planner/Progress.
 */
export interface SettingsRefreshMarkers {
  lastRefreshDate: string | null;
  lastRefreshAttemptAt: string | null;
}

export interface ISettingsRepository {
  getSettings(userId: string): Promise<UserSettingsDto | null>;
  updateSettings(userId: string, input: UpdateSettingsRequest): Promise<UserSettingsDto>;
  createDefaultSettings(userId: string, input?: CreateDefaultSettingsRequest): Promise<UserSettingsDto>;

  /**
   * Read the nightly-scheduler refresh markers for one user (null when the user
   * has no settings row). User-bound — never a cross-user scan.
   */
  getRefreshMarkers(userId: string): Promise<SettingsRefreshMarkers | null>;

  /** Stamp `last_refresh_attempt_at = now()` for one user (fairness rotation). */
  markRefreshAttempt(userId: string): Promise<void>;

  /**
   * Stamp `last_refresh_date = <date>` for one user after a successful refresh.
   * `date` is a YYYY-MM-DD Europe/Istanbul calendar date computed by the caller.
   */
  markRefreshSuccess(userId: string, date: string): Promise<void>;
}
