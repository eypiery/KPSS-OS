/**
 * @fileoverview In-Memory Settings Repository Adapter for fast hermetic unit testing.
 */

import type {
  CreateDefaultSettingsRequest,
  UpdateSettingsRequest,
  UserSettingsDto,
} from "@kpss/contracts";
import type { ISettingsContentProvider, ISettingsRepository } from "../domain/types.js";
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

  clear(): void {
    this.settings.clear();
  }
}
