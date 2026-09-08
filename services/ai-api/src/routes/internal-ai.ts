/**
 * @fileoverview Internal system routes for AI Coach persistence (/v1/internal/ai).
 * Authenticates an explicit workload caller with its AI pair credential.
 * User JWTs alone cannot reach these endpoints or supply arbitrary userId overrides.
 */

import {
  createBadRequestError,
  createNotFoundError,
  type AiCoachMessageDto,
  type AiCoachThreadDto,
  type AiCoachUsageRecordDto,
  type AiRateLimitStatusDto,
  type AiThreadMessagesResponse,
  type AiUsageSummaryDto,
  type AppendAiMessageRequest,
  type ConsumeAiRateLimitRequest,
  type CreateAiThreadRequest,
  type RecordAiUsageRequest,
} from "@kpss/contracts";
import {
  HttpServer,
  type RequestContext,
  type ServiceAuthPolicy,
  requireServiceAuth,
} from "@kpss/service-core";
import type { IAiPersistenceRepository } from "../domain/types.js";

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function registerInternalAiRoutes(
  server: HttpServer,
  repo: IAiPersistenceRepository,
  serviceAuthPolicy: ServiceAuthPolicy
): void {
  // 1. POST /v1/internal/ai/usage — Record invocation usage metrics
  server.post(
    "/v1/internal/ai/usage",
    async (ctx: RequestContext): Promise<AiCoachUsageRecordDto> => {
      requireServiceAuth(ctx, serviceAuthPolicy);

      const body = ctx.body as Partial<RecordAiUsageRequest> | undefined;
      if (!body?.userId || !UUID_RE.test(body.userId)) {
        throw createBadRequestError("userId (UUID) gereklidir.");
      }
      if (!body.provider || !body.model || typeof body.latencyMs !== "number" || !body.status) {
        throw createBadRequestError("provider, model, latencyMs ve status zorunludur.");
      }

      return await repo.recordUsage({
        userId: body.userId,
        threadId: body.threadId,
        provider: body.provider,
        model: body.model,
        latencyMs: body.latencyMs,
        status: body.status,
        inputTokens: body.inputTokens,
        outputTokens: body.outputTokens,
        totalTokens: body.totalTokens,
        errorMessage: body.errorMessage,
      });
    }
  );

  // 2. GET /v1/internal/ai/usage-summary — Query user usage aggregation
  server.get(
    "/v1/internal/ai/usage-summary",
    async (ctx: RequestContext): Promise<AiUsageSummaryDto> => {
      requireServiceAuth(ctx, serviceAuthPolicy);

      const userId = ctx.query?.userId;
      if (!userId || !UUID_RE.test(userId)) {
        throw createBadRequestError("userId (UUID) query parametresi zorunludur.");
      }

      const sinceStr = ctx.query?.since;
      const since = sinceStr ? new Date(sinceStr) : undefined;

      return await repo.getUserUsageSummary(userId, { since });
    }
  );

  // 3. POST /v1/internal/ai/rate-limit — Atomically consume and check rate limits
  server.post(
    "/v1/internal/ai/rate-limit",
    async (ctx: RequestContext): Promise<AiRateLimitStatusDto> => {
      requireServiceAuth(ctx, serviceAuthPolicy);

      const body = ctx.body as Partial<ConsumeAiRateLimitRequest> | undefined;
      if (!body?.userId || !UUID_RE.test(body.userId)) {
        throw createBadRequestError("userId (UUID) zorunludur.");
      }

      return await repo.checkAndConsumeRateLimit(body.userId, {
        maxPerMinute: body.maxPerMinute,
        maxPerHour: body.maxPerHour,
      });
    }
  );

  // 4. POST /v1/internal/ai/threads — System thread creation
  server.post(
    "/v1/internal/ai/threads",
    async (ctx: RequestContext): Promise<AiCoachThreadDto> => {
      requireServiceAuth(ctx, serviceAuthPolicy);

      const body = ctx.body as (Partial<CreateAiThreadRequest> & { userId?: string }) | undefined;
      if (!body?.userId || !UUID_RE.test(body.userId)) {
        throw createBadRequestError("userId (UUID) zorunludur.");
      }

      return await repo.createThread(body.userId, body.title);
    }
  );

  // 5. GET /v1/internal/ai/threads — System thread listing
  server.get(
    "/v1/internal/ai/threads",
    async (ctx: RequestContext): Promise<{ threads: AiCoachThreadDto[] }> => {
      requireServiceAuth(ctx, serviceAuthPolicy);

      const userId = ctx.query?.userId;
      if (!userId || !UUID_RE.test(userId)) {
        throw createBadRequestError("userId (UUID) query parametresi zorunludur.");
      }

      const limit = ctx.query?.limit ? parseInt(ctx.query.limit, 10) : undefined;
      const cursor = ctx.query?.cursor;

      const threads = await repo.listThreads(userId, { limit, cursor });
      return { threads };
    }
  );

  // 6. GET /v1/internal/ai/threads/:id — System get thread
  server.get(
    "/v1/internal/ai/threads/:id",
    async (ctx: RequestContext): Promise<AiCoachThreadDto> => {
      requireServiceAuth(ctx, serviceAuthPolicy);

      const userId = ctx.query?.userId;
      const threadId = ctx.params?.id;
      if (!userId || !UUID_RE.test(userId)) {
        throw createBadRequestError("userId (UUID) query parametresi zorunludur.");
      }
      if (!threadId || !UUID_RE.test(threadId)) {
        throw createBadRequestError("Geçersiz thread ID.");
      }

      const thread = await repo.getThreadById(userId, threadId);
      if (!thread) {
        throw createNotFoundError("Konuşma dizisi bulunamadı veya erişim yetkiniz yok.");
      }

      return thread;
    }
  );

  // 7. DELETE /v1/internal/ai/threads/:id — System delete thread
  server.delete(
    "/v1/internal/ai/threads/:id",
    async (ctx: RequestContext): Promise<{ ok: boolean }> => {
      requireServiceAuth(ctx, serviceAuthPolicy);

      const userId = ctx.query?.userId;
      const threadId = ctx.params?.id;
      if (!userId || !UUID_RE.test(userId)) {
        throw createBadRequestError("userId (UUID) query parametresi zorunludur.");
      }
      if (!threadId || !UUID_RE.test(threadId)) {
        throw createBadRequestError("Geçersiz thread ID.");
      }

      const deleted = await repo.deleteThread(userId, threadId);
      if (!deleted) {
        throw createNotFoundError("Konuşma dizisi bulunamadı veya erişim yetkiniz yok.");
      }

      return { ok: true };
    }
  );

  // 8. GET /v1/internal/ai/threads/:id/messages — System get thread messages
  server.get(
    "/v1/internal/ai/threads/:id/messages",
    async (ctx: RequestContext): Promise<AiThreadMessagesResponse> => {
      requireServiceAuth(ctx, serviceAuthPolicy);

      const userId = ctx.query?.userId;
      const threadId = ctx.params?.id;
      if (!userId || !UUID_RE.test(userId)) {
        throw createBadRequestError("userId (UUID) query parametresi zorunludur.");
      }
      if (!threadId || !UUID_RE.test(threadId)) {
        throw createBadRequestError("Geçersiz thread ID.");
      }

      const limit = ctx.query?.limit ? parseInt(ctx.query.limit, 10) : undefined;
      const cursor = ctx.query?.cursor;

      try {
        return await repo.listMessages(userId, threadId, { limit, cursor });
      } catch {
        throw createNotFoundError("Konuşma dizisi bulunamadı veya erişim yetkiniz yok.");
      }
    }
  );

  // 9. POST /v1/internal/ai/threads/:id/messages — System append message
  server.post(
    "/v1/internal/ai/threads/:id/messages",
    async (ctx: RequestContext): Promise<AiCoachMessageDto> => {
      requireServiceAuth(ctx, serviceAuthPolicy);

      const threadId = ctx.params?.id;
      if (!threadId || !UUID_RE.test(threadId)) {
        throw createBadRequestError("Geçersiz thread ID.");
      }

      const body = ctx.body as (Partial<AppendAiMessageRequest> & { userId?: string }) | undefined;
      if (!body?.userId || !UUID_RE.test(body.userId)) {
        throw createBadRequestError("userId (UUID) zorunludur.");
      }
      if (!body.role || (body.role !== "user" && body.role !== "assistant")) {
        throw createBadRequestError("Geçersiz rol: 'user' veya 'assistant' olmalıdır.");
      }
      if (!body.content || typeof body.content !== "string" || body.content.trim().length === 0) {
        throw createBadRequestError("Mesaj içeriği gereklidir.");
      }

      try {
        return await repo.appendMessage(body.userId, threadId, {
          role: body.role,
          content: body.content,
        });
      } catch {
        throw createNotFoundError("Konuşma dizisi bulunamadı veya erişim yetkiniz yok.");
      }
    }
  );
}
