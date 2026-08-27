/**
 * @fileoverview Data Transfer Objects (DTOs) and contracts for KPSS-OS Settings Service.
 * Strict boundary: zero database schemas, zero secrets, zero server actions.
 */

import type { HealthStatus } from "./game.js";

export type ThemePreference = "dark" | "light";

export interface UserSettingsDto {
  userId: string;
  examDate: string;
  targetNetTotal: number;
  targetNets: Record<string, number>;
  dailyReviewCap: number;
  srDebtThreshold: number;
  theme: ThemePreference;
  createdAt?: string;
  updatedAt?: string;
}

export interface UpdateSettingsRequest {
  examDate: string;
  targetNetTotal: number;
  targetNets: Record<string, number>;
  dailyReviewCap: number;
  srDebtThreshold: number;
  theme: ThemePreference;
}

export interface CreateDefaultSettingsRequest {
  examDate?: string;
  targetNetTotal?: number;
  targetNets?: Record<string, number>;
  dailyReviewCap?: number;
  srDebtThreshold?: number;
  theme?: ThemePreference;
}

// ============================================================================
// SETTINGS-CUTOVER-A — backup + internal scheduler contracts
// ============================================================================

/**
 * Full user-scoped settings row for backup/restore. Extends the public DTO with
 * the nightly-scheduler refresh markers, which are part of the current backup
 * envelope.
 */
export interface SettingsBackupDto {
  userId: string;
  examDate: string;
  targetNetTotal: number;
  targetNets: Record<string, number>;
  dailyReviewCap: number;
  srDebtThreshold: number;
  theme: ThemePreference;
  lastRefreshDate: string | null;
  lastRefreshAttemptAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

/** User-scoped restore payload — a full settings row upsert (markers included). */
export interface SettingsImportRequest {
  examDate: string;
  targetNetTotal: number;
  targetNets: Record<string, number>;
  dailyReviewCap: number;
  srDebtThreshold: number;
  theme: ThemePreference;
  lastRefreshDate?: string | null;
  lastRefreshAttemptAt?: string | null;
}

/** Nightly-scheduler refresh markers (internal / service-authenticated). */
export interface SettingsRefreshMarkersDto {
  lastRefreshDate: string | null;
  lastRefreshAttemptAt: string | null;
}

/**
 * Bounded/fair nightly refresh-candidate windowing. Settings owns the ordering
 * (`last_refresh_attempt_at ASC NULLS FIRST, user_id ASC`), the priority quota,
 * and the daily-success floor (`last_refresh_date`). The `priorityUserIds` pool
 * (mastery-dirty ∪ SR-due) is computed by the caller and passed in.
 */
export interface SettingsRefreshCandidatesRequest {
  today: string;
  priorityUserIds: string[];
  priorityLimit: number;
  totalLimit: number;
}

export interface SettingsRefreshCandidatesResponse {
  userIds: string[];
}

export interface SettingsMarkRefreshAttemptRequest {
  userId: string;
}

export interface SettingsMarkRefreshSuccessRequest {
  userId: string;
  date: string;
}

export interface SettingsMetaDto {
  service: string;
  version: string;
  environment: string;
  uptimeSeconds: number;
  capabilities: {
    userSettings: boolean;
    defaultProvisioning: boolean;
    themeManagement: boolean;
  };
}

export interface SettingsHealthResponse {
  status: HealthStatus;
  service: string;
  version: string;
  timestamp: string;
  details?: Record<string, unknown>;
}
