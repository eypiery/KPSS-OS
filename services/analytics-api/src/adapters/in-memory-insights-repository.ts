/**
 * @fileoverview In-Memory Insights Repository Adapter for fast hermetic unit testing.
 */

import { randomUUID } from "node:crypto";
import type {
  CreateInsightInput,
  InsightDto,
  InsightsBackupDto,
  InsightsImportRequest,
  InsightsImportResponse,
} from "@kpss/contracts";
import type { IInsightsRepository, InsightListOptions } from "../domain/types.js";
import { createInsightOwnershipConflictError } from "../domain/insight-import.js";

export class InMemoryInsightsRepository implements IInsightsRepository {
  private readonly insights = new Map<string, InsightDto>();

  async listActiveInsights(userId: string): Promise<InsightDto[]> {
    return Array.from(this.insights.values())
      .filter((i) => i.userId === userId && i.status === "aktif")
      .sort((a, b) => {
        const severityRank = { kritik: 3, uyari: 2, bilgi: 1 };
        const rankDiff = (severityRank[b.severity] ?? 0) - (severityRank[a.severity] ?? 0);
        if (rankDiff !== 0) return rankDiff;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }

  async listInsights(userId: string, options?: InsightListOptions): Promise<InsightDto[]> {
    const limit = Math.min(500, Math.max(1, options?.limit ?? 50));
    const rank = { kritik: 3, uyari: 2, bilgi: 1 } as const;
    return Array.from(this.insights.values())
      .filter((i) => {
        if (i.userId !== userId) return false;
        if (options?.status && i.status !== options.status) return false;
        const day = i.createdAt.slice(0, 10);
        if (options?.from && day < options.from) return false;
        if (options?.to && day > options.to) return false;
        return true;
      })
      .sort((a, b) => {
        if (options?.orderBySeverity) {
          const d = (rank[b.severity] ?? 0) - (rank[a.severity] ?? 0);
          if (d !== 0) return d;
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      })
      .slice(0, limit);
  }

  async getInsight(userId: string, id: string): Promise<InsightDto | null> {
    const insight = this.insights.get(id);
    if (!insight || insight.userId !== userId) return null;
    return insight;
  }

  async createInsight(userId: string, input: CreateInsightInput): Promise<InsightDto> {
    // Check unique constraint (user_id, dedupe_key)
    const existing = Array.from(this.insights.values()).find(
      (i) => i.userId === userId && i.dedupeKey === input.dedupeKey,
    );
    if (existing) {
      throw new Error(`Unique constraint violation: insight with dedupeKey '${input.dedupeKey}' already exists for user.`);
    }

    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();
    const insight: InsightDto = {
      id,
      userId,
      type: input.type,
      severity: input.severity,
      title: input.title,
      body: input.body,
      subjectId: input.subjectId ?? null,
      topicId: input.topicId ?? null,
      status: input.status ?? "aktif",
      ruleKey: input.ruleKey,
      dedupeKey: input.dedupeKey,
      createdAt: input.createdAt ?? now,
      updatedAt: input.updatedAt ?? now,
    };

    this.insights.set(id, insight);
    return insight;
  }

  async upsertInsight(userId: string, input: CreateInsightInput): Promise<InsightDto> {
    const existing = Array.from(this.insights.values()).find(
      (i) => i.userId === userId && i.dedupeKey === input.dedupeKey,
    );

    const now = new Date().toISOString();
    if (existing) {
      const updated: InsightDto = {
        ...existing,
        type: input.type,
        severity: input.severity,
        title: input.title,
        body: input.body,
        subjectId: input.subjectId ?? existing.subjectId,
        topicId: input.topicId ?? existing.topicId,
        status: input.status ?? existing.status,
        updatedAt: now,
      };
      this.insights.set(existing.id, updated);
      return updated;
    }

    return this.createInsight(userId, input);
  }

  async batchUpsertInsights(
    userId: string,
    inputs: CreateInsightInput[],
  ): Promise<{ created: number; skipped: number }> {
    let created = 0;
    let skipped = 0;

    for (const input of inputs) {
      const existing = Array.from(this.insights.values()).find(
        (i) => i.userId === userId && i.dedupeKey === input.dedupeKey,
      );
      if (existing) {
        skipped++;
      } else {
        await this.createInsight(userId, input);
        created++;
      }
    }

    return { created, skipped };
  }

  async reconcileInsights(
    userId: string,
    input: { signals: CreateInsightInput[]; evaluatedTopicIds: string[] },
  ): Promise<{ created: number; resolved: number }> {
    const triggered = new Set(input.signals.map((s) => s.dedupeKey));
    const evaluated = new Set(input.evaluatedTopicIds);
    const now = new Date().toISOString();

    let resolved = 0;
    for (const ins of Array.from(this.insights.values())) {
      if (ins.userId !== userId || ins.status !== "aktif") continue;
      if (ins.ruleKey === "R1" && ins.topicId && !evaluated.has(ins.topicId)) continue;
      if (!triggered.has(ins.dedupeKey)) {
        this.insights.set(ins.id, { ...ins, status: "cozuldu", updatedAt: now });
        resolved++;
      }
    }

    let created = 0;
    for (const s of input.signals) {
      const existing = Array.from(this.insights.values()).find(
        (i) => i.userId === userId && i.dedupeKey === s.dedupeKey,
      );
      if (existing) continue;
      await this.createInsight(userId, s);
      created++;
    }

    return { created, resolved };
  }

  async markInsightRead(userId: string, id: string, now?: Date): Promise<boolean> {
    const insight = this.insights.get(id);
    if (!insight || insight.userId !== userId) return false;

    this.insights.set(id, {
      ...insight,
      status: "okundu",
      updatedAt: (now ?? new Date()).toISOString(),
    });
    return true;
  }

  async archiveInsight(userId: string, id: string, now?: Date): Promise<boolean> {
    const insight = this.insights.get(id);
    if (!insight || insight.userId !== userId) return false;

    this.insights.set(id, {
      ...insight,
      status: "arsiv",
      updatedAt: (now ?? new Date()).toISOString(),
    });
    return true;
  }

  async resolveInsights(userId: string, ids: string[]): Promise<number> {
    let count = 0;
    const now = new Date().toISOString();
    for (const id of ids) {
      const insight = this.insights.get(id);
      if (insight && insight.userId === userId) {
        this.insights.set(id, {
          ...insight,
          status: "cozuldu",
          updatedAt: now,
        });
        count++;
      }
    }
    return count;
  }

  async exportBackup(userId: string): Promise<InsightsBackupDto> {
    const userInsights = Array.from(this.insights.values()).filter((i) => i.userId === userId);
    return {
      userId,
      exportedAt: new Date().toISOString(),
      insights: userInsights,
    };
  }

  async importBackup(userId: string, data: InsightsImportRequest): Promise<InsightsImportResponse> {
    // W4-N owner immutability (domain/insight-import.ts) — same rule as the PostgreSQL repository: an id held by ANOTHER
    // learner rejects the WHOLE import before anything changes.
    for (const ins of data.insights ?? []) {
      const holder = ins.id ? this.insights.get(ins.id) : undefined;
      if (holder && holder.userId !== userId) throw createInsightOwnershipConflictError();
    }

    // Delete existing
    for (const [k, v] of this.insights.entries()) {
      if (v.userId === userId) this.insights.delete(k);
    }

    let count = 0;
    for (const ins of data.insights ?? []) {
      const id = ins.id ?? randomUUID();
      this.insights.set(id, { ...ins, id, userId });
      count++;
    }

    return {
      success: true,
      counts: {
        insights: count,
      },
    };
  }

  clear(): void {
    this.insights.clear();
  }
}

export function createInMemoryInsightsRepository(): IInsightsRepository {
  return new InMemoryInsightsRepository();
}
