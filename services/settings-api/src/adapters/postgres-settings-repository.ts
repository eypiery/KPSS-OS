/**
 * @fileoverview PostgreSQL implementation of the Settings Repository.
 * Physical Isolation: executes strictly against the dedicated Settings database.
 * Touches exactly one table — `settings`. Zero access to subjects/topics/
 * profiles/program_days/tasks/study_sessions/daily_metrics; default target-net
 * weights come from the ISettingsContentProvider seam, never a DB read.
 *
 * SETTINGS-CUTOVER-A — this is the production runtime repository. The Settings
 * API fail-closes if SETTINGS_DATABASE_URL is absent. No Core fallback.
 */

import type postgres from "postgres";
import type {
  CreateDefaultSettingsRequest,
  SettingsBackupDto,
  SettingsImportRequest,
  SettingsRefreshCandidatesRequest,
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

  async getRefreshCandidates(input: SettingsRefreshCandidatesRequest): Promise<string[]> {
    const { today, priorityUserIds, priorityLimit, totalLimit } = input;
    const pool = [...new Set(priorityUserIds)];

    const rows = await this.sql<{ userId: string }[]>`
      WITH priority AS (
        SELECT unnest(${pool}::uuid[]) AS user_id
      ),
      priority_selected AS (
        SELECT s.user_id, s.last_refresh_attempt_at
        FROM settings s
        JOIN priority p ON p.user_id = s.user_id
        ORDER BY s.last_refresh_attempt_at ASC NULLS FIRST, s.user_id ASC
        LIMIT least(${priorityLimit}::int, ${totalLimit}::int)
      ),
      remaining AS (
        SELECT s.user_id
        FROM settings s
        WHERE s.user_id NOT IN (SELECT user_id FROM priority_selected)
          AND (
            EXISTS (SELECT 1 FROM priority p2 WHERE p2.user_id = s.user_id)
            OR s.last_refresh_date IS NULL
            OR s.last_refresh_date < ${today}::date
          )
        ORDER BY s.last_refresh_attempt_at ASC NULLS FIRST, s.user_id ASC
        LIMIT greatest(${totalLimit}::int - (SELECT count(*)::int FROM priority_selected), 0)
      )
      SELECT user_id AS "userId" FROM priority_selected
      UNION ALL
      SELECT user_id AS "userId" FROM remaining
    `;
    return rows.map((r) => r.userId);
  }

  async exportSettings(userId: string): Promise<SettingsBackupDto | null> {
    const rows = await this.sql<Record<string, unknown>[]>`
      SELECT user_id, exam_date, target_net_total, target_nets, daily_review_cap, sr_debt_threshold, theme,
             last_refresh_date::text AS last_refresh_date, last_refresh_attempt_at, created_at, updated_at
      FROM settings
      WHERE user_id = ${userId}::uuid
      LIMIT 1
    `;
    if (rows.length === 0) return null;
    const row = rows[0];
    const base = mapSettingsRow(row);
    return {
      ...base,
      lastRefreshDate: row.last_refresh_date == null ? null : String(row.last_refresh_date),
      lastRefreshAttemptAt:
        row.last_refresh_attempt_at == null ? null : toIsoString(row.last_refresh_attempt_at),
    };
  }

  async importSettings(userId: string, input: SettingsImportRequest): Promise<SettingsBackupDto> {
    const targetNetsJson: Record<string, string> = {};
    for (const [subjectId, net] of Object.entries(input.targetNets)) {
      targetNetsJson[subjectId] = Number(net).toFixed(2);
    }

    await this.sql.begin(async (tx) => {
      await tx`
        INSERT INTO settings (
          user_id, exam_date, target_net_total, target_nets, daily_review_cap, sr_debt_threshold, theme,
          last_refresh_date, last_refresh_attempt_at
        ) VALUES (
          ${userId}::uuid,
          ${input.examDate}::date,
          ${input.targetNetTotal.toFixed(2)}::numeric,
          ${tx.json(targetNetsJson)},
          ${input.dailyReviewCap},
          ${input.srDebtThreshold},
          ${input.theme},
          ${input.lastRefreshDate ?? null},
          ${input.lastRefreshAttemptAt ?? null}
        )
        ON CONFLICT (user_id) DO UPDATE SET
          exam_date = EXCLUDED.exam_date,
          target_net_total = EXCLUDED.target_net_total,
          target_nets = EXCLUDED.target_nets,
          daily_review_cap = EXCLUDED.daily_review_cap,
          sr_debt_threshold = EXCLUDED.sr_debt_threshold,
          theme = EXCLUDED.theme,
          last_refresh_date = EXCLUDED.last_refresh_date,
          last_refresh_attempt_at = EXCLUDED.last_refresh_attempt_at,
          updated_at = NOW()
      `;
    });

    const exported = await this.exportSettings(userId);
    if (!exported) throw new Error("Ayarlar içe aktarılamadı.");
    return exported;
  }
}
