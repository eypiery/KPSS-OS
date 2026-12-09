/**
 * @fileoverview In-Memory Settings Repository Adapter for fast hermetic unit testing.
 *
 * W11-P: the scheduler markers live in a separate in-memory scheduler-state
 * store (`refreshSchedule`), not in the Settings aggregate. The marker methods
 * kept on this class are compatibility delegates to that store.
 */

import type {
  CreateDefaultSettingsRequest,
  SettingsBackupDto,
  SettingsImportRequest,
  SettingsRefreshCandidatesRequest,
  UpdateSettingsRequest,
  UserSettingsDto,
} from "@kpss/contracts";
import type {
  ISettingsContentProvider,
  ISettingsRepository,
  SettingsRefreshMarkers,
} from "../domain/types.js";
import { InMemoryRefreshScheduleRepository } from "./in-memory-refresh-schedule-repository.js";
import {
  DEFAULT_DAILY_REVIEW_CAP,
  DEFAULT_EXAM_DATE,
  DEFAULT_SR_DEBT_THRESHOLD,
  DEFAULT_TARGET_NET_TOTAL,
  DEFAULT_THEME,
  computeDefaultTargetNets,
} from "../domain/defaults.js";
import { CanonicalContentProvider } from "./content-provider.js";

export class InMemorySettingsRepository implements ISettingsRepository {
  private readonly settings = new Map<string, UserSettingsDto>();
  private readonly contentProvider: ISettingsContentProvider;
  readonly refreshSchedule: InMemoryRefreshScheduleRepository;

  constructor(contentProvider?: ISettingsContentProvider) {
    this.contentProvider = contentProvider ?? new CanonicalContentProvider();
    this.refreshSchedule = new InMemoryRefreshScheduleRepository({
      has: (userId) => this.settings.has(userId),
      list: () => [...this.settings.keys()],
    });
  }

  async getSettings(userId: string): Promise<UserSettingsDto | null> {
    return this.settings.get(userId) ?? null;
  }

  async updateSettings(userId: string, input: UpdateSettingsRequest): Promise<UserSettingsDto> {
    const existing = this.settings.get(userId);
    const now = new Date().toISOString();

    const updated: UserSettingsDto = {
      userId,
      examDate: input.examDate,
      targetNetTotal: input.targetNetTotal,
      targetNets: { ...input.targetNets },
      dailyReviewCap: input.dailyReviewCap,
      srDebtThreshold: input.srDebtThreshold,
      theme: input.theme,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    this.settings.set(userId, updated);
    return updated;
  }

  async createDefaultSettings(
    userId: string,
    input?: CreateDefaultSettingsRequest,
  ): Promise<UserSettingsDto> {
    const existing = this.settings.get(userId);
    if (existing) {
      return existing;
    }

    const now = new Date().toISOString();
    const targetNetTotal = input?.targetNetTotal ?? DEFAULT_TARGET_NET_TOTAL;

    let targetNets: Record<string, number> = {};
    if (input?.targetNets && Object.keys(input.targetNets).length > 0) {
      targetNets = { ...input.targetNets };
    } else {
      const weights = await this.contentProvider.getSubjectWeights();
      targetNets = computeDefaultTargetNets(weights, targetNetTotal);
    }

    const created: UserSettingsDto = {
      userId,
      examDate: input?.examDate ?? DEFAULT_EXAM_DATE,
      targetNetTotal,
      targetNets,
      dailyReviewCap: input?.dailyReviewCap ?? DEFAULT_DAILY_REVIEW_CAP,
      srDebtThreshold: input?.srDebtThreshold ?? DEFAULT_SR_DEBT_THRESHOLD,
      theme: input?.theme ?? DEFAULT_THEME,
      createdAt: now,
      updatedAt: now,
    };

    this.settings.set(userId, created);
    this.refreshSchedule.discardOrphanedSchedule(userId);
    return created;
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
    const s = this.settings.get(userId);
    if (!s) return null;
    const m = (await this.refreshSchedule.getRefreshMarkers(userId)) ?? {
      lastRefreshDate: null,
      lastRefreshAttemptAt: null,
    };
    return {
      userId,
      examDate: s.examDate,
      targetNetTotal: s.targetNetTotal,
      targetNets: { ...s.targetNets },
      dailyReviewCap: s.dailyReviewCap,
      srDebtThreshold: s.srDebtThreshold,
      theme: s.theme,
      lastRefreshDate: m.lastRefreshDate,
      lastRefreshAttemptAt: m.lastRefreshAttemptAt,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    };
  }

  async importSettings(userId: string, input: SettingsImportRequest): Promise<SettingsBackupDto> {
    const now = new Date().toISOString();
    const existing = this.settings.get(userId);
    this.settings.set(userId, {
      userId,
      examDate: input.examDate,
      targetNetTotal: input.targetNetTotal,
      targetNets: { ...input.targetNets },
      dailyReviewCap: input.dailyReviewCap,
      srDebtThreshold: input.srDebtThreshold,
      theme: input.theme,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
    this.refreshSchedule.restoreMarkers(userId, {
      lastRefreshDate: input.lastRefreshDate ?? null,
      lastRefreshAttemptAt: input.lastRefreshAttemptAt ?? null,
    });
    const exported = await this.exportSettings(userId);
    if (!exported) throw new Error("Ayarlar içe aktarılamadı.");
    return exported;
  }

  clearUser(userId: string): void {
    this.settings.delete(userId);
    this.refreshSchedule.clearUser(userId);
  }

  clear(): void {
    this.settings.clear();
    this.refreshSchedule.clear();
  }
}
