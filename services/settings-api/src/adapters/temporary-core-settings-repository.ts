/**
 * @fileoverview Temporary Core Database Adapter for Settings Repository.
 *
 * NOTE: This adapter is a transitional compatibility bridge that accesses the current
 * Core 'settings' table before physical database isolation (SETTINGS-DB-A).
 * Strict Boundary: It has ZERO access to subjects, topics, profiles, program_days, or tasks.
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
    examDate: row.exam_date instanceof Date ? row.exam_date.toISOString().slice(0, 10) : String(row.exam_date),
    targetNetTotal: Number(row.target_net_total ?? 0),
    targetNets,
    dailyReviewCap: Number(row.daily_review_cap ?? 40),
    srDebtThreshold: Number(row.sr_debt_threshold ?? 15),
    theme,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at ?? ""),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at ?? ""),
  };
}

export class TemporaryCoreSettingsRepository implements ISettingsRepository {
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
    // Check if already exists (idempotency)
    const existing = await this.getSettings(userId);
    if (existing) {
      return existing;
    }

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
      // Derive proportional target nets via Content provider seam (ZERO database reads to subjects table)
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
    const rows = await this.sql`
      SELECT last_refresh_date::text AS last_refresh_date, last_refresh_attempt_at
      FROM settings
      WHERE user_id = ${userId}::uuid
      LIMIT 1
    `;
    if (rows.length === 0) return null;
    const attempt = rows[0].last_refresh_attempt_at;
    return {
      lastRefreshDate: rows[0].last_refresh_date == null ? null : String(rows[0].last_refresh_date),
      lastRefreshAttemptAt:
        attempt == null ? null : attempt instanceof Date ? attempt.toISOString() : String(attempt),
    };
  }

  async markRefreshAttempt(userId: string): Promise<void> {
    await this.sql`UPDATE settings SET last_refresh_attempt_at = NOW() WHERE user_id = ${userId}::uuid`;
  }

  async markRefreshSuccess(userId: string, date: string): Promise<void> {
    await this.sql`UPDATE settings SET last_refresh_date = ${date}::date WHERE user_id = ${userId}::uuid`;
  }

  async getRefreshCandidates(input: SettingsRefreshCandidatesRequest): Promise<string[]> {
    const pool = [...new Set(input.priorityUserIds)];
    const rows = await this.sql<{ userId: string }[]>`
      WITH priority AS (
        SELECT unnest(${pool}::uuid[]) AS user_id
      ),
      priority_selected AS (
        SELECT s.user_id, s.last_refresh_attempt_at
        FROM settings s
        JOIN priority p ON p.user_id = s.user_id
        ORDER BY s.last_refresh_attempt_at ASC NULLS FIRST, s.user_id ASC
        LIMIT least(${input.priorityLimit}::int, ${input.totalLimit}::int)
      ),
      remaining AS (
        SELECT s.user_id
        FROM settings s
        WHERE s.user_id NOT IN (SELECT user_id FROM priority_selected)
          AND (
            EXISTS (SELECT 1 FROM priority p2 WHERE p2.user_id = s.user_id)
            OR s.last_refresh_date IS NULL
            OR s.last_refresh_date < ${input.today}::date
          )
        ORDER BY s.last_refresh_attempt_at ASC NULLS FIRST, s.user_id ASC
        LIMIT greatest(${input.totalLimit}::int - (SELECT count(*)::int FROM priority_selected), 0)
      )
      SELECT user_id AS "userId" FROM priority_selected
      UNION ALL
      SELECT user_id AS "userId" FROM remaining
    `;
    return rows.map((r) => r.userId);
  }

  async exportSettings(userId: string): Promise<SettingsBackupDto | null> {
    const rows = await this.sql`
      SELECT user_id, exam_date, target_net_total, target_nets, daily_review_cap, sr_debt_threshold, theme,
             last_refresh_date::text AS last_refresh_date, last_refresh_attempt_at, created_at, updated_at
      FROM settings WHERE user_id = ${userId}::uuid LIMIT 1
    `;
    if (rows.length === 0) return null;
    const row = rows[0];
    const attempt = row.last_refresh_attempt_at;
    return {
      ...mapSettingsRow(row),
      lastRefreshDate: row.last_refresh_date == null ? null : String(row.last_refresh_date),
      lastRefreshAttemptAt:
        attempt == null ? null : attempt instanceof Date ? attempt.toISOString() : String(attempt),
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
          ${userId}::uuid, ${input.examDate}::date, ${input.targetNetTotal.toFixed(2)}::numeric,
          ${tx.json(targetNetsJson)}, ${input.dailyReviewCap}, ${input.srDebtThreshold}, ${input.theme},
          ${input.lastRefreshDate ?? null}, ${input.lastRefreshAttemptAt ?? null}
        )
        ON CONFLICT (user_id) DO UPDATE SET
          exam_date = EXCLUDED.exam_date, target_net_total = EXCLUDED.target_net_total,
          target_nets = EXCLUDED.target_nets, daily_review_cap = EXCLUDED.daily_review_cap,
          sr_debt_threshold = EXCLUDED.sr_debt_threshold, theme = EXCLUDED.theme,
          last_refresh_date = EXCLUDED.last_refresh_date,
          last_refresh_attempt_at = EXCLUDED.last_refresh_attempt_at, updated_at = NOW()
      `;
    });
    const exported = await this.exportSettings(userId);
    if (!exported) throw new Error("Ayarlar içe aktarılamadı.");
    return exported;
  }
}
