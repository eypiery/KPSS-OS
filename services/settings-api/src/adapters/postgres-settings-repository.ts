/**
 * @fileoverview PostgreSQL implementation of the Settings Repository.
 * Physical Isolation: executes strictly against the dedicated Settings database.
 * Touches exactly one table — `settings`. Zero access to subjects/topics/
 * profiles/program_days/tasks/study_sessions/daily_metrics; default target-net
 * weights come from the ISettingsContentProvider seam, never a DB read.
 *
 * SETTINGS-DB-FOUNDATION-A — proven but NOT the runtime wiring yet; the Settings
 * API production/start path still uses TemporaryCoreSettingsRepository until
 * SETTINGS-CUTOVER-A.
 */

import type postgres from "postgres";
import type {
  CreateDefaultSettingsRequest,
  ThemePreference,
  UpdateSettingsRequest,
  UserSettingsDto,
} from "@kpss/contracts";
import type {
  ISettingsContentProvider,
  ISettingsRepository,
  SettingsRefreshMarkers,
} from "../domain/types.js";
import {
  DEFAULT_DAILY_REVIEW_CAP,
  DEFAULT_EXAM_DATE,
  DEFAULT_SR_DEBT_THRESHOLD,
  DEFAULT_TARGET_NET_TOTAL,
  DEFAULT_THEME,
  computeDefaultTargetNets,
} from "../domain/defaults.js";
import { CanonicalContentProvider } from "./content-provider.js";

function toDateString(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? "");
}

function mapSettingsRow(row: Record<string, unknown>): UserSettingsDto {
  const targetNetsRaw = (row.target_nets ?? {}) as Record<string, unknown>;
  const targetNets: Record<string, number> = {};
  for (const [key, val] of Object.entries(targetNetsRaw)) {
    targetNets[key] = Number(val);
  }

  const rawTheme = String(row.theme ?? "dark");
  const theme: ThemePreference = rawTheme === "light" ? "light" : "dark";

  return {
    userId: String(row.user_id),
    examDate: toDateString(row.exam_date),
    targetNetTotal: Number(row.target_net_total ?? 0),
    targetNets,
    dailyReviewCap: Number(row.daily_review_cap ?? DEFAULT_DAILY_REVIEW_CAP),
    srDebtThreshold: Number(row.sr_debt_threshold ?? DEFAULT_SR_DEBT_THRESHOLD),
    theme,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

export class PostgresSettingsRepository implements ISettingsRepository {
  private readonly contentProvider: ISettingsContentProvider;

  constructor(
    private readonly sql: postgres.Sql,
    contentProvider?: ISettingsContentProvider,
  ) {
    this.contentProvider = contentProvider ?? new CanonicalContentProvider();
  }

  async getSettings(userId: string): Promise<UserSettingsDto | null> {
    const rows = await this.sql`
      SELECT user_id, exam_date, target_net_total, target_nets, daily_review_cap, sr_debt_threshold, theme, created_at, updated_at
      FROM settings
      WHERE user_id = ${userId}::uuid
      LIMIT 1
    `;
    if (rows.length === 0) return null;
    return mapSettingsRow(rows[0]);
  }

  async updateSettings(userId: string, input: UpdateSettingsRequest): Promise<UserSettingsDto> {
    const targetNetsJson: Record<string, string> = {};
    for (const [subjectId, net] of Object.entries(input.targetNets)) {
      targetNetsJson[subjectId] = Number(net).toFixed(2);
    }

    const rows = await this.sql`
      UPDATE settings SET
        exam_date = ${input.examDate}::date,
        target_net_total = ${input.targetNetTotal.toFixed(2)}::numeric,
        target_nets = ${this.sql.json(targetNetsJson)},
        daily_review_cap = ${input.dailyReviewCap},
        sr_debt_threshold = ${input.srDebtThreshold},
        theme = ${input.theme},
        updated_at = NOW()
      WHERE user_id = ${userId}::uuid
      RETURNING user_id, exam_date, target_net_total, target_nets, daily_review_cap, sr_debt_threshold, theme, created_at, updated_at
    `;

    if (rows.length === 0) {
      throw new Error("Ayarlar bulunamadı.");
    }
    return mapSettingsRow(rows[0]);
  }

  async createDefaultSettings(
    userId: string,
    input?: CreateDefaultSettingsRequest,
  ): Promise<UserSettingsDto> {
    const existing = await this.getSettings(userId);
    if (existing) return existing;

    const examDate = input?.examDate ?? DEFAULT_EXAM_DATE;
    const targetNetTotal = input?.targetNetTotal ?? DEFAULT_TARGET_NET_TOTAL;
    const dailyReviewCap = input?.dailyReviewCap ?? DEFAULT_DAILY_REVIEW_CAP;
    const srDebtThreshold = input?.srDebtThreshold ?? DEFAULT_SR_DEBT_THRESHOLD;
    const theme = input?.theme ?? DEFAULT_THEME;

    const targetNetsJson: Record<string, string> = {};
    if (input?.targetNets && Object.keys(input.targetNets).length > 0) {
      for (const [subjectId, net] of Object.entries(input.targetNets)) {
        targetNetsJson[subjectId] = Number(net).toFixed(2);
      }
    } else {
      // Proportional default via the Content provider seam — ZERO DB reads to subjects.
      const weights = await this.contentProvider.getSubjectWeights();
      const calculatedNets = computeDefaultTargetNets(weights, targetNetTotal);
      for (const [subjectId, net] of Object.entries(calculatedNets)) {
        targetNetsJson[subjectId] = net.toFixed(2);
      }
    }

    const rows = await this.sql`
      INSERT INTO settings (
        user_id, exam_date, target_net_total, target_nets, daily_review_cap, sr_debt_threshold, theme
      ) VALUES (
        ${userId}::uuid,
        ${examDate}::date,
        ${targetNetTotal.toFixed(2)}::numeric,
        ${this.sql.json(targetNetsJson)},
        ${dailyReviewCap},
        ${srDebtThreshold},
        ${theme}
      )
      ON CONFLICT (user_id) DO UPDATE SET
        updated_at = NOW()
      RETURNING user_id, exam_date, target_net_total, target_nets, daily_review_cap, sr_debt_threshold, theme, created_at, updated_at
    `;
    return mapSettingsRow(rows[0]);
  }

  async getRefreshMarkers(userId: string): Promise<SettingsRefreshMarkers | null> {
    const rows = await this.sql<
      { last_refresh_date: string | null; last_refresh_attempt_at: unknown }[]
    >`
      SELECT last_refresh_date::text, last_refresh_attempt_at
      FROM settings
      WHERE user_id = ${userId}::uuid
      LIMIT 1
    `;
    if (rows.length === 0) return null;
    return {
      lastRefreshDate: rows[0].last_refresh_date ?? null,
      lastRefreshAttemptAt:
        rows[0].last_refresh_attempt_at == null ? null : toIsoString(rows[0].last_refresh_attempt_at),
    };
  }

  async markRefreshAttempt(userId: string): Promise<void> {
    await this.sql`
      UPDATE settings SET last_refresh_attempt_at = NOW()
      WHERE user_id = ${userId}::uuid
    `;
  }

  async markRefreshSuccess(userId: string, date: string): Promise<void> {
    await this.sql`
      UPDATE settings SET last_refresh_date = ${date}::date
      WHERE user_id = ${userId}::uuid
    `;
  }
}
