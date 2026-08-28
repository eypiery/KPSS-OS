/**
 * @fileoverview Internal system routes for AI Coach persistence (/v1/internal/ai).
 * Authenticates via x-service-auth / AI_SERVICE_SECRET (constant-time, fail-closed).
 * User JWTs alone cannot reach these endpoints or supply arbitrary userId overrides.
 */

import {
  createBadRequestError,
  type AiCoachUsageRecordDto,
  type AiRateLimitStatusDto,
  type AiUsageSummaryDto,
  type ConsumeAiRateLimitRequest,
  type RecordAiUsageRequest,
} from "@kpss/contracts";
import { HttpServer, type RequestContext, requireServiceAuth } from "@kpss/service-core";
import type { IAiPersistenceRepository } from "../domain/types.js";

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function registerInternalAiRoutes(
  server: HttpServer,
  repo: IAiPersistenceRepository,
  serviceSecret: string | undefined
): void {
  // 1. POST /v1/internal/ai/usage — Record invocation usage metrics
  server.post(
    "/v1/internal/ai/usage",
    async (ctx: RequestContext): Promise<AiCoachUsageRecordDto> => {
      requireServiceAuth(ctx, serviceSecret);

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
      requireServiceAuth(ctx, serviceSecret);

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
      requireServiceAuth(ctx, serviceSecret);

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
}
