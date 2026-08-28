/**
 * @fileoverview Dedicated PostgreSQL persistence repository for AI Coach Service.
 * Physical Isolation: Owns ONLY ai_coach_threads, ai_coach_messages, ai_coach_usage, ai_coach_rate_limits.
 * Zero cross-service DB foreign keys. Scalar user_id ownership with strict isolation.
 */

import postgres from "postgres";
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

interface ThreadRow {
  id: string;
  user_id: string;
  title: string;
  created_at: Date;
  updated_at: Date;
}

interface MessageRow {
  id: string;
  thread_id: string;
  user_id: string;
  role: string;
  content: string;
  created_at: Date;
}

interface UsageRow {
  id: string;
  user_id: string;
  thread_id: string | null;
  provider: string;
  model: string;
  requested_at: Date;
  latency_ms: number;
  status: string;
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
  error_message: string | null;
}

export class PostgresAiPersistenceRepository implements IAiPersistenceRepository {
  constructor(private readonly sql: postgres.Sql) {}

  // ==========================================================================
  // THREAD OPERATIONS
  // ==========================================================================

  public async createThread(userId: string, title?: string): Promise<AiCoachThreadDto> {
    const safeTitle = (title ?? "Yeni konuşma").trim().slice(0, MAX_THREAD_TITLE_LENGTH) || "Yeni konuşma";

    const [row] = await this.sql<ThreadRow[]>`
      INSERT INTO ai_coach_threads (user_id, title)
      VALUES (${userId}, ${safeTitle})
      RETURNING id, user_id, title, created_at, updated_at
    `;

    return {
      id: row.id,
      userId: row.user_id,
      title: row.title,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    };
  }

  public async getThreadById(userId: string, threadId: string): Promise<AiCoachThreadDto | null> {
    const [row] = await this.sql<ThreadRow[]>`
      SELECT id, user_id, title, created_at, updated_at
      FROM ai_coach_threads
      WHERE id = ${threadId} AND user_id = ${userId}
    `;

    if (!row) return null;

    return {
      id: row.id,
      userId: row.user_id,
      title: row.title,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    };
  }

  public async listThreads(
    userId: string,
    options?: { limit?: number; cursor?: string }
  ): Promise<AiCoachThreadDto[]> {
    const limit = Math.min(50, Math.max(1, options?.limit ?? 20));

    const rows = await this.sql<ThreadRow[]>`
      SELECT id, user_id, title, created_at, updated_at
      FROM ai_coach_threads
      WHERE user_id = ${userId}
      ORDER BY updated_at DESC, id DESC
      LIMIT ${limit}
    `;

    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      title: r.title,
      createdAt: r.created_at.toISOString(),
      updatedAt: r.updated_at.toISOString(),
    }));
  }

  public async updateThreadTitle(
    userId: string,
    threadId: string,
    title: string
  ): Promise<AiCoachThreadDto | null> {
    const safeTitle = title.trim().slice(0, MAX_THREAD_TITLE_LENGTH) || "Yeni konuşma";

    const [row] = await this.sql<ThreadRow[]>`
      UPDATE ai_coach_threads
      SET title = ${safeTitle}, updated_at = NOW()
      WHERE id = ${threadId} AND user_id = ${userId}
      RETURNING id, user_id, title, created_at, updated_at
    `;

    if (!row) return null;

    return {
      id: row.id,
      userId: row.user_id,
      title: row.title,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    };
  }

  public async deleteThread(userId: string, threadId: string): Promise<boolean> {
    const rows = await this.sql<{ id: string }[]>`
      DELETE FROM ai_coach_threads
      WHERE id = ${threadId} AND user_id = ${userId}
      RETURNING id
    `;

    return rows.length > 0;
  }

  // ==========================================================================
  // MESSAGE OPERATIONS
  // ==========================================================================

  public async appendMessage(
    userId: string,
    threadId: string,
    data: { role: "user" | "assistant"; content: string; createdAt?: Date }
  ): Promise<AiCoachMessageDto> {
    const safeContent = data.content.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!safeContent) {
      throw new Error("Message content cannot be empty.");
    }

    return await this.sql.begin(async (tx) => {
      // 1. Verify thread ownership
      const [thread] = await tx<ThreadRow[]>`
        SELECT id FROM ai_coach_threads
        WHERE id = ${threadId} AND user_id = ${userId}
      `;

      if (!thread) {
        throw new Error(`Thread not found or ownership mismatch: ${threadId}`);
      }

      // 2. Insert message
      const createdAt = data.createdAt ?? new Date();
      const [row] = await tx<MessageRow[]>`
        INSERT INTO ai_coach_messages (thread_id, user_id, role, content, created_at)
        VALUES (${threadId}, ${userId}, ${data.role}, ${safeContent}, ${createdAt})
        RETURNING id, thread_id, user_id, role, content, created_at
      `;

      // 3. Update thread updatedAt
      await tx`
        UPDATE ai_coach_threads
        SET updated_at = ${createdAt}
        WHERE id = ${threadId}
      `;

      return {
        id: row.id,
        threadId: row.thread_id,
        userId: row.user_id,
        role: row.role as "user" | "assistant",
        content: row.content,
        createdAt: row.created_at.toISOString(),
      };
    });
  }

  public async listMessages(
    userId: string,
    threadId: string,
    options?: { limit?: number; cursor?: string }
  ): Promise<AiThreadMessagesResponse> {
    // 1. Verify thread ownership
    const [thread] = await this.sql<ThreadRow[]>`
      SELECT id FROM ai_coach_threads
      WHERE id = ${threadId} AND user_id = ${userId}
    `;

    if (!thread) {
      throw new Error(`Thread not found: ${threadId}`);
    }

    const limit = Math.min(50, Math.max(1, options?.limit ?? 30));

    let rows: MessageRow[];
    if (options?.cursor) {
      const [cursorTime, cursorId] = options.cursor.split("_");
      const cursorDate = cursorTime ? new Date(cursorTime) : null;

      if (cursorDate && cursorId) {
        rows = await this.sql<MessageRow[]>`
          SELECT id, thread_id, user_id, role, content, created_at
          FROM ai_coach_messages
          WHERE thread_id = ${threadId}
            AND user_id = ${userId}
            AND (created_at < ${cursorDate} OR (created_at = ${cursorDate} AND id < ${cursorId}))
          ORDER BY created_at DESC, id DESC
          LIMIT ${limit + 1}
        `;
      } else {
        rows = await this.sql<MessageRow[]>`
          SELECT id, thread_id, user_id, role, content, created_at
          FROM ai_coach_messages
          WHERE thread_id = ${threadId} AND user_id = ${userId}
          ORDER BY created_at DESC, id DESC
          LIMIT ${limit + 1}
        `;
      }
    } else {
      rows = await this.sql<MessageRow[]>`
        SELECT id, thread_id, user_id, role, content, created_at
        FROM ai_coach_messages
        WHERE thread_id = ${threadId} AND user_id = ${userId}
        ORDER BY created_at DESC, id DESC
        LIMIT ${limit + 1}
      `;
    }

    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;

    let nextCursor: string | null = null;
    if (hasMore && pageRows.length > 0) {
      const last = pageRows[pageRows.length - 1];
      nextCursor = `${last.created_at.toISOString()}_${last.id}`;
    }

    // Return in chronological ascending order
    const items: AiCoachMessageDto[] = pageRows.reverse().map((r) => ({
      id: r.id,
      threadId: r.thread_id,
      userId: r.user_id,
      role: r.role as "user" | "assistant",
      content: r.content,
      createdAt: r.created_at.toISOString(),
    }));

    return { items, nextCursor };
  }

  // ==========================================================================
  // USAGE OPERATIONS
  // ==========================================================================

  public async recordUsage(data: RecordUsageParams): Promise<AiCoachUsageRecordDto> {
    const requestedAt = data.requestedAt ?? new Date();
    const errorMessage = data.errorMessage ? data.errorMessage.slice(0, 500) : null;

    const [row] = await this.sql<UsageRow[]>`
      INSERT INTO ai_coach_usage (
        user_id, thread_id, provider, model, latency_ms, status,
        input_tokens, output_tokens, total_tokens, error_message, requested_at
      )
      VALUES (
        ${data.userId},
        ${data.threadId ?? null},
        ${data.provider},
        ${data.model},
        ${Math.max(0, data.latencyMs)},
        ${data.status},
        ${data.inputTokens ?? null},
        ${data.outputTokens ?? null},
        ${data.totalTokens ?? null},
        ${errorMessage},
        ${requestedAt}
      )
      RETURNING id, user_id, thread_id, provider, model, latency_ms, status,
                input_tokens, output_tokens, total_tokens, error_message, requested_at
    `;

    return {
      id: row.id,
      userId: row.user_id,
      threadId: row.thread_id,
      provider: row.provider,
      model: row.model,
      requestedAt: row.requested_at.toISOString(),
      latencyMs: row.latency_ms,
      status: row.status as AiCoachUsageStatus,
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
      totalTokens: row.total_tokens,
      errorMessage: row.error_message,
    };
  }

  public async getUserUsageSummary(
    userId: string,
    options?: { since?: Date }
  ): Promise<AiUsageSummaryDto> {
    let rows: {
      total_requests: number;
      total_tokens: number;
      input_tokens: number;
      output_tokens: number;
    }[];

    if (options?.since) {
      rows = await this.sql`
        SELECT
          COUNT(*)::int AS total_requests,
          COALESCE(SUM(total_tokens), 0)::int AS total_tokens,
          COALESCE(SUM(input_tokens), 0)::int AS input_tokens,
          COALESCE(SUM(output_tokens), 0)::int AS output_tokens
        FROM ai_coach_usage
        WHERE user_id = ${userId} AND requested_at >= ${options.since}
      `;
    } else {
      rows = await this.sql`
        SELECT
          COUNT(*)::int AS total_requests,
          COALESCE(SUM(total_tokens), 0)::int AS total_tokens,
          COALESCE(SUM(input_tokens), 0)::int AS input_tokens,
          COALESCE(SUM(output_tokens), 0)::int AS output_tokens
        FROM ai_coach_usage
        WHERE user_id = ${userId}
      `;
    }

    const row = rows[0] ?? { total_requests: 0, total_tokens: 0, input_tokens: 0, output_tokens: 0 };
    return {
      totalRequests: row.total_requests,
      totalTokens: row.total_tokens,
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
    };
  }

  // ==========================================================================
  // RATE LIMIT OPERATIONS (ATOMIC UPSERT)
  // ==========================================================================

  public async checkAndConsumeRateLimit(
    userId: string,
    options?: { maxPerMinute?: number; maxPerHour?: number; now?: Date }
  ): Promise<AiRateLimitStatusDto> {
    const maxPerMinute = options?.maxPerMinute ?? DEFAULT_AI_RATE_LIMIT_PER_MINUTE;
    const maxPerHour = options?.maxPerHour ?? DEFAULT_AI_RATE_LIMIT_PER_HOUR;
    const now = options?.now ?? new Date();

    // Atomic minute upsert
    const minuteRows = options?.now
      ? await this.sql<{ count: number }[]>`
          INSERT INTO ai_coach_rate_limits (user_id, window_type, window_start, request_count, updated_at)
          VALUES (${userId}, 'minute', date_trunc('minute', ${options.now}::timestamptz), 1, ${options.now})
          ON CONFLICT (user_id, window_type, window_start)
          DO UPDATE SET
            request_count = ai_coach_rate_limits.request_count + 1,
            updated_at = ${options.now}
          RETURNING request_count as "count"
        `
      : await this.sql<{ count: number }[]>`
          INSERT INTO ai_coach_rate_limits (user_id, window_type, window_start, request_count, updated_at)
          VALUES (${userId}, 'minute', date_trunc('minute', now()), 1, now())
          ON CONFLICT (user_id, window_type, window_start)
          DO UPDATE SET
            request_count = ai_coach_rate_limits.request_count + 1,
            updated_at = now()
          RETURNING request_count as "count"
        `;

    const minuteCount = minuteRows[0]?.count ?? 1;

    // Atomic hour upsert
    const hourRows = options?.now
      ? await this.sql<{ count: number }[]>`
          INSERT INTO ai_coach_rate_limits (user_id, window_type, window_start, request_count, updated_at)
          VALUES (${userId}, 'hour', date_trunc('hour', ${options.now}::timestamptz), 1, ${options.now})
          ON CONFLICT (user_id, window_type, window_start)
          DO UPDATE SET
            request_count = ai_coach_rate_limits.request_count + 1,
            updated_at = ${options.now}
          RETURNING request_count as "count"
        `
      : await this.sql<{ count: number }[]>`
          INSERT INTO ai_coach_rate_limits (user_id, window_type, window_start, request_count, updated_at)
          VALUES (${userId}, 'hour', date_trunc('hour', now()), 1, now())
          ON CONFLICT (user_id, window_type, window_start)
          DO UPDATE SET
            request_count = ai_coach_rate_limits.request_count + 1,
            updated_at = now()
          RETURNING request_count as "count"
        `;

    const hourCount = hourRows[0]?.count ?? 1;

    if (minuteCount > maxPerMinute) {
      return { allowed: false, retryAfterSeconds: 60, minuteCount, hourCount };
    }

    if (hourCount > maxPerHour) {
      return { allowed: false, retryAfterSeconds: 3600, minuteCount, hourCount };
    }

    return { allowed: true, minuteCount, hourCount };
  }
}
