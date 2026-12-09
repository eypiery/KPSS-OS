/**
 * @fileoverview PostgreSQL implementation of the Settings Repository.
 * Physical Isolation: executes strictly against the dedicated Settings database.
 * Touches the `settings` table (the Preferences aggregate) and, only through
 * `PostgresRefreshScheduleRepository`, the W11-P scheduler-state table. Zero access to subjects/topics/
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
import { PostgresRefreshScheduleRepository } from "./postgres-refresh-schedule-repository.js";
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
  /** W11-P scheduler-state store (separate table, D-W11-1). */
  readonly refreshSchedule: PostgresRefreshScheduleRepository;

  constructor(
    private readonly sql: postgres.Sql,
    contentProvider?: ISettingsContentProvider,
  ) {
    this.contentProvider = contentProvider ?? new CanonicalContentProvider();
    this.refreshSchedule = new PostgresRefreshScheduleRepository(sql);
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

    // A newly provisioned settings row starts with null scheduler markers: any
    // schedule row orphaned by an earlier, deleted settings row is discarded in
    // the same transaction (W11-P; the former single row had no such residue).
    const row = await this.sql.begin(async (tx) => {
      const inserted = await tx<Record<string, unknown>[]>`
        INSERT INTO settings (
          user_id, exam_date, target_net_total, target_nets, daily_review_cap, sr_debt_threshold, theme
        ) VALUES (
          ${userId}::uuid,
          ${examDate}::date,
          ${targetNetTotal.toFixed(2)}::numeric,
          ${tx.json(targetNetsJson)},
          ${dailyReviewCap},
          ${srDebtThreshold},
          ${theme}
        )
        ON CONFLICT (user_id) DO UPDATE SET
          updated_at = NOW()
        RETURNING user_id, exam_date, target_net_total, target_nets, daily_review_cap, sr_debt_threshold, theme, created_at, updated_at,
                  (xmax = 0) AS w11_inserted
      `;
      if (inserted[0]?.w11_inserted === true) {
        await this.refreshSchedule.discardOrphanedSchedule(userId, tx);
      }
      return inserted[0];
    });
    return mapSettingsRow(row);
  }

  /** Compatibility delegate to `refreshSchedule` (W11-P). */
  async getRefreshMarkers(userId: string): Promise<SettingsRefreshMarkers | null> {
    return this.refreshSchedule.getRefreshMarkers(userId);
  }

  /** Compatibility delegate to `refreshSchedule` (W11-P). */
  async markRefreshAttempt(userId: string): Promise<void> {
    return this.refreshSchedule.markRefreshAttempt(userId);
  }

  /** Compatibility delegate to `refreshSchedule` (W11-P). */
  async markRefreshSuccess(userId: string, date: string): Promise<void> {
    return this.refreshSchedule.markRefreshSuccess(userId, date);
  }

  /** Compatibility delegate to `refreshSchedule` (W11-P). */
  async getRefreshCandidates(input: SettingsRefreshCandidatesRequest): Promise<string[]> {
    return this.refreshSchedule.getRefreshCandidates(input);
  }

  async exportSettings(userId: string): Promise<SettingsBackupDto | null> {
    // Aggregate row and scheduler markers are read in one transaction; the
    // backup envelope keeps its pre-split key order (markers last).
    const result = await this.sql.begin(async (tx) => {
      const rows = await tx<Record<string, unknown>[]>`
        SELECT user_id, exam_date, target_net_total, target_nets, daily_review_cap, sr_debt_threshold, theme, created_at, updated_at
        FROM settings
        WHERE user_id = ${userId}::uuid
        LIMIT 1
      `;
      if (rows.length === 0) return null;
      const markers = await this.refreshSchedule.readMarkers(userId, tx);
      return { row: rows[0], markers };
    });
    if (!result) return null;
    const base = mapSettingsRow(result.row);
    return {
      ...base,
      lastRefreshDate: result.markers?.lastRefreshDate ?? null,
      lastRefreshAttemptAt: result.markers?.lastRefreshAttemptAt ?? null,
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
          user_id, exam_date, target_net_total, target_nets, daily_review_cap, sr_debt_threshold, theme
        ) VALUES (
          ${userId}::uuid,
          ${input.examDate}::date,
          ${input.targetNetTotal.toFixed(2)}::numeric,
          ${tx.json(targetNetsJson)},
          ${input.dailyReviewCap},
          ${input.srDebtThreshold},
          ${input.theme}
        )
        ON CONFLICT (user_id) DO UPDATE SET
          exam_date = EXCLUDED.exam_date,
          target_net_total = EXCLUDED.target_net_total,
          target_nets = EXCLUDED.target_nets,
          daily_review_cap = EXCLUDED.daily_review_cap,
          sr_debt_threshold = EXCLUDED.sr_debt_threshold,
          theme = EXCLUDED.theme,
          updated_at = NOW()
      `;
      // W11-P: the markers are restored into the scheduler-state table in the
      // same transaction (C7 behaviour unchanged by design, D-W11-16).
      await this.refreshSchedule.restoreMarkers(
        userId,
        {
          lastRefreshDate: input.lastRefreshDate ?? null,
          lastRefreshAttemptAt: input.lastRefreshAttemptAt ?? null,
        },
        tx,
      );
    });

    const exported = await this.exportSettings(userId);
    if (!exported) throw new Error("Ayarlar içe aktarılamadı.");
    return exported;
  }
}
