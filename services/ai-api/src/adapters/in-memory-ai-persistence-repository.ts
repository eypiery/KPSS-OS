/**
 * @fileoverview In-memory persistence repository for AI Coach Service testing.
 * Strict boundary: Used ONLY for unit tests and local isolation. NEVER production fallback.
 */

import { randomUUID } from "node:crypto";
import type {
  AiCoachMessageDto,
  AiCoachThreadDto,
  AiCoachUsageRecordDto,
  AiCoachUsageStatus,
  AiRateLimitStatusDto,
  AiThreadMessagesResponse,
  AiUsageSummaryDto,
} from "@kpss/contracts";
import type {
  IAiPersistenceRepository,
  RecordUsageParams,
} from "../domain/types.js";

const DEFAULT_AI_RATE_LIMIT_PER_MINUTE = 10;
const DEFAULT_AI_RATE_LIMIT_PER_HOUR = 60;
const MAX_THREAD_TITLE_LENGTH = 100;
const MAX_MESSAGE_LENGTH = 5000;

interface StoredThread {
  id: string;
  userId: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredMessage {
  id: string;
  threadId: string;
  userId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: Date;
}

interface StoredUsage {
  id: string;
  userId: string;
  threadId: string | null;
  provider: string;
  model: string;
  requestedAt: Date;
  latencyMs: number;
  status: string;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  errorMessage: string | null;
}

export class InMemoryAiPersistenceRepository implements IAiPersistenceRepository {
  public threads: StoredThread[] = [];
  public messages: StoredMessage[] = [];
  public usageLogs: StoredUsage[] = [];
  public rateLimits: Map<string, { count: number; updatedAt: Date }> = new Map();

  public clear(): void {
    this.threads = [];
    this.messages = [];
    this.usageLogs = [];
    this.rateLimits.clear();
  }

  // ==========================================================================
  // THREADS
  // ==========================================================================

  public async createThread(userId: string, title?: string): Promise<AiCoachThreadDto> {
    const safeTitle = (title ?? "Yeni konuşma").trim().slice(0, MAX_THREAD_TITLE_LENGTH) || "Yeni konuşma";
    const now = new Date();
    const thread: StoredThread = {
      id: randomUUID(),
      userId,
      title: safeTitle,
      createdAt: now,
      updatedAt: now,
    };
    this.threads.push(thread);

    return {
      id: thread.id,
      userId: thread.userId,
      title: thread.title,
      createdAt: thread.createdAt.toISOString(),
      updatedAt: thread.updatedAt.toISOString(),
    };
  }

  public async getThreadById(userId: string, threadId: string): Promise<AiCoachThreadDto | null> {
    const thread = this.threads.find((t) => t.id === threadId && t.userId === userId);
    if (!thread) return null;

    return {
      id: thread.id,
      userId: thread.userId,
      title: thread.title,
      createdAt: thread.createdAt.toISOString(),
      updatedAt: thread.updatedAt.toISOString(),
    };
  }

  public async listThreads(
    userId: string,
    options?: { limit?: number; cursor?: string }
  ): Promise<AiCoachThreadDto[]> {
    const limit = Math.min(50, Math.max(1, options?.limit ?? 20));
    const userThreads = this.threads
      .filter((t) => t.userId === userId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || b.id.localeCompare(a.id))
      .slice(0, limit);

    return userThreads.map((t) => ({
      id: t.id,
      userId: t.userId,
      title: t.title,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    }));
  }

  public async updateThreadTitle(
    userId: string,
    threadId: string,
    title: string
  ): Promise<AiCoachThreadDto | null> {
    const thread = this.threads.find((t) => t.id === threadId && t.userId === userId);
    if (!thread) return null;

    thread.title = title.trim().slice(0, MAX_THREAD_TITLE_LENGTH) || "Yeni konuşma";
    thread.updatedAt = new Date();

    return {
      id: thread.id,
      userId: thread.userId,
      title: thread.title,
      createdAt: thread.createdAt.toISOString(),
      updatedAt: thread.updatedAt.toISOString(),
    };
  }

  public async deleteThread(userId: string, threadId: string): Promise<boolean> {
    const index = this.threads.findIndex((t) => t.id === threadId && t.userId === userId);
    if (index === -1) return false;

    this.threads.splice(index, 1);
    this.messages = this.messages.filter((m) => m.threadId !== threadId);
    return true;
  }

  // ==========================================================================
  // MESSAGES
  // ==========================================================================

  public async appendMessage(
    userId: string,
    threadId: string,
    data: { role: "user" | "assistant"; content: string; createdAt?: Date }
  ): Promise<AiCoachMessageDto> {
    const thread = this.threads.find((t) => t.id === threadId && t.userId === userId);
    if (!thread) {
      throw new Error(`Thread not found or ownership mismatch: ${threadId}`);
    }

    const safeContent = data.content.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!safeContent) {
      throw new Error("Message content cannot be empty.");
    }

    const createdAt = data.createdAt ?? new Date();
    const msg: StoredMessage = {
      id: randomUUID(),
      threadId,
      userId,
      role: data.role,
      content: safeContent,
      createdAt,
    };
    this.messages.push(msg);
    thread.updatedAt = createdAt;

    return {
      id: msg.id,
      threadId: msg.threadId,
      userId: msg.userId,
      role: msg.role,
      content: msg.content,
      createdAt: msg.createdAt.toISOString(),
    };
  }

  public async listMessages(
    userId: string,
    threadId: string,
    options?: { limit?: number; cursor?: string }
  ): Promise<AiThreadMessagesResponse> {
    const thread = this.threads.find((t) => t.id === threadId && t.userId === userId);
    if (!thread) {
      throw new Error(`Thread not found: ${threadId}`);
    }

    const limit = Math.min(50, Math.max(1, options?.limit ?? 30));
    let matching = this.messages
      .filter((m) => m.threadId === threadId && m.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));

    if (options?.cursor) {
      const [cursorTime, cursorId] = options.cursor.split("_");
      const cursorDate = cursorTime ? new Date(cursorTime) : null;
      if (cursorDate && cursorId) {
        matching = matching.filter(
          (m) =>
            m.createdAt.getTime() < cursorDate.getTime() ||
            (m.createdAt.getTime() === cursorDate.getTime() && m.id < cursorId)
        );
      }
    }

    const hasMore = matching.length > limit;
    const pageRows = hasMore ? matching.slice(0, limit) : matching;

    let nextCursor: string | null = null;
    if (hasMore && pageRows.length > 0) {
      const last = pageRows[pageRows.length - 1];
      nextCursor = `${last.createdAt.toISOString()}_${last.id}`;
    }

    const items: AiCoachMessageDto[] = pageRows.reverse().map((m) => ({
      id: m.id,
      threadId: m.threadId,
      userId: m.userId,
      role: m.role,
      content: m.content,
      createdAt: m.createdAt.toISOString(),
    }));

    return { items, nextCursor };
  }

  // ==========================================================================
  // USAGE
  // ==========================================================================

  public async recordUsage(data: RecordUsageParams): Promise<AiCoachUsageRecordDto> {
    const requestedAt = data.requestedAt ?? new Date();
    const log: StoredUsage = {
      id: randomUUID(),
      userId: data.userId,
      threadId: data.threadId ?? null,
      provider: data.provider,
      model: data.model,
      latencyMs: Math.max(0, data.latencyMs),
      status: data.status,
      inputTokens: data.inputTokens ?? null,
      outputTokens: data.outputTokens ?? null,
      totalTokens: data.totalTokens ?? null,
      errorMessage: data.errorMessage ? data.errorMessage.slice(0, 500) : null,
      requestedAt,
    };
    this.usageLogs.push(log);

    return {
      id: log.id,
      userId: log.userId,
      threadId: log.threadId,
      provider: log.provider,
      model: log.model,
      requestedAt: log.requestedAt.toISOString(),
      latencyMs: log.latencyMs,
      status: log.status as AiCoachUsageStatus,
      inputTokens: log.inputTokens,
      outputTokens: log.outputTokens,
      totalTokens: log.totalTokens,
      errorMessage: log.errorMessage,
    };
  }

  public async getUserUsageSummary(
    userId: string,
    options?: { since?: Date }
  ): Promise<AiUsageSummaryDto> {
    const logs = this.usageLogs.filter(
      (l) => l.userId === userId && (!options?.since || l.requestedAt >= options.since)
    );

    const totalRequests = logs.length;
    const totalTokens = logs.reduce((sum, l) => sum + (l.totalTokens ?? 0), 0);
    const inputTokens = logs.reduce((sum, l) => sum + (l.inputTokens ?? 0), 0);
    const outputTokens = logs.reduce((sum, l) => sum + (l.outputTokens ?? 0), 0);

    return { totalRequests, totalTokens, inputTokens, outputTokens };
  }

  // ==========================================================================
  // RATE LIMIT
  // ==========================================================================

  public async checkAndConsumeRateLimit(
    userId: string,
    options?: { maxPerMinute?: number; maxPerHour?: number; now?: Date }
  ): Promise<AiRateLimitStatusDto> {
    const maxPerMinute = options?.maxPerMinute ?? DEFAULT_AI_RATE_LIMIT_PER_MINUTE;
    const maxPerHour = options?.maxPerHour ?? DEFAULT_AI_RATE_LIMIT_PER_HOUR;
    const now = options?.now ?? new Date();

    const minuteKey = `${userId}:minute:${now.getUTCFullYear()}-${now.getUTCMonth()}-${now.getUTCDate()}:${now.getUTCHours()}:${now.getUTCMinutes()}`;
    const hourKey = `${userId}:hour:${now.getUTCFullYear()}-${now.getUTCMonth()}-${now.getUTCDate()}:${now.getUTCHours()}`;

    const minuteEntry = this.rateLimits.get(minuteKey) ?? { count: 0, updatedAt: now };
    minuteEntry.count += 1;
    minuteEntry.updatedAt = now;
    this.rateLimits.set(minuteKey, minuteEntry);

    const hourEntry = this.rateLimits.get(hourKey) ?? { count: 0, updatedAt: now };
    hourEntry.count += 1;
    hourEntry.updatedAt = now;
    this.rateLimits.set(hourKey, hourEntry);

    if (minuteEntry.count > maxPerMinute) {
      return { allowed: false, retryAfterSeconds: 60, minuteCount: minuteEntry.count, hourCount: hourEntry.count };
    }

    if (hourEntry.count > maxPerHour) {
      return { allowed: false, retryAfterSeconds: 3600, minuteCount: minuteEntry.count, hourCount: hourEntry.count };
    }

    return { allowed: true, minuteCount: minuteEntry.count, hourCount: hourEntry.count };
  }
}
