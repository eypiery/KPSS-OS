/**
 * @fileoverview In-Memory Settings Repository Adapter for fast hermetic unit testing.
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
  private readonly refreshMarkers = new Map<string, SettingsRefreshMarkers>();
  private readonly contentProvider: ISettingsContentProvider;

  constructor(contentProvider?: ISettingsContentProvider) {
    this.contentProvider = contentProvider ?? new CanonicalContentProvider();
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
    return created;
  }

  async getRefreshMarkers(userId: string): Promise<SettingsRefreshMarkers | null> {
    if (!this.settings.has(userId)) return null;
    return this.refreshMarkers.get(userId) ?? { lastRefreshDate: null, lastRefreshAttemptAt: null };
  }

  async markRefreshAttempt(userId: string): Promise<void> {
    if (!this.settings.has(userId)) return;
    const current = this.refreshMarkers.get(userId) ?? { lastRefreshDate: null, lastRefreshAttemptAt: null };
    this.refreshMarkers.set(userId, { ...current, lastRefreshAttemptAt: new Date().toISOString() });
  }

  async markRefreshSuccess(userId: string, date: string): Promise<void> {
    if (!this.settings.has(userId)) return;
    const current = this.refreshMarkers.get(userId) ?? { lastRefreshDate: null, lastRefreshAttemptAt: null };
    this.refreshMarkers.set(userId, { ...current, lastRefreshDate: date });
  }

  private marker(userId: string): SettingsRefreshMarkers {
    return this.refreshMarkers.get(userId) ?? { lastRefreshDate: null, lastRefreshAttemptAt: null };
  }

  async getRefreshCandidates(input: SettingsRefreshCandidatesRequest): Promise<string[]> {
    const { today, priorityUserIds, priorityLimit, totalLimit } = input;
    const pool = new Set(priorityUserIds);
    const users = [...this.settings.keys()];

    const cmp = (a: string, b: string): number => {
      const aa = this.marker(a).lastRefreshAttemptAt;
      const bb = this.marker(b).lastRefreshAttemptAt;
      if (aa === null && bb !== null) return -1;
      if (aa !== null && bb === null) return 1;
      if (aa !== null && bb !== null && aa !== bb) return aa < bb ? -1 : 1;
      return a < b ? -1 : a > b ? 1 : 0;
    };

    const prioritySelected = users
      .filter((u) => pool.has(u))
      .sort(cmp)
      .slice(0, Math.min(priorityLimit, totalLimit));
    const selected = new Set(prioritySelected);

    const remaining = users
      .filter((u) => !selected.has(u))
      .filter((u) => {
        const m = this.marker(u);
        return pool.has(u) || m.lastRefreshDate === null || m.lastRefreshDate < today;
      })
      .sort(cmp)
      .slice(0, Math.max(totalLimit - prioritySelected.length, 0));

    return [...prioritySelected, ...remaining];
  }

  async exportSettings(userId: string): Promise<SettingsBackupDto | null> {
    const s = this.settings.get(userId);
    if (!s) return null;
    const m = this.marker(userId);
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
    this.refreshMarkers.set(userId, {
      lastRefreshDate: input.lastRefreshDate ?? null,
      lastRefreshAttemptAt: input.lastRefreshAttemptAt ?? null,
    });
    const exported = await this.exportSettings(userId);
    if (!exported) throw new Error("Ayarlar içe aktarılamadı.");
    return exported;
  }

  clearUser(userId: string): void {
    this.settings.delete(userId);
    this.refreshMarkers.delete(userId);
  }

  clear(): void {
    this.settings.clear();
    this.refreshMarkers.clear();
  }
}
