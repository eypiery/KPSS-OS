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
