/**
 * @fileoverview Internal Progress reads for daily_metrics / planner-closing flows.
 *
 * Each route accepts EITHER a user JWT (identity = verified sub) OR an internal
 * caller presenting `x-service-auth` (PROGRESS_SERVICE_SECRET) with an explicit
 * userId. Fail-closed: a bare userId without service auth is never trusted.
 */

import {
  createBadRequestError,
  type BatchTaskQuestionCountResponse,
  type ProgressAiContextDto,
  type ProgressCronInsightInputsResponse,
  type ProgressCronMasteryResponse,
  type ProgressCronSrDebtResponse,
  type ProgressPriorityCandidatesResponse,
  type StudyDailyActivityResponse,
  type StudyDaySessionTotalsDto,
} from "@kpss/contracts";
import {
  HttpServer,
  RequestContext,
  hasValidServiceAuth,
  requireAuthenticatedUser,
} from "@kpss/service-core";
import type { ProgressRepositories } from "../domain/types.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;


export function registerInternalProgressRoutes(
  server: HttpServer,
  repositories: ProgressRepositories,
  serviceSecret: string | undefined,
): void {
  function resolveActor(ctx: RequestContext, explicitUserId?: unknown): string {
    if (hasValidServiceAuth(ctx, serviceSecret)) {
      if (typeof explicitUserId !== "string" || !explicitUserId.trim()) {
        throw createBadRequestError("Internal çağrı için geçerli userId zorunludur.");
      }
      return explicitUserId.trim();
    }
    return requireAuthenticatedUser(ctx).userId;
  }


  function requireServiceAuth(ctx: RequestContext): void {
    if (!hasValidServiceAuth(ctx, serviceSecret)) {
      throw createBadRequestError("Bu işlem için yetkili servis parolası zorunludur.");
    }
  }

  server.post(
    "/v1/internal/progress/tasks/batch-total-questions",
    async (ctx: RequestContext): Promise<BatchTaskQuestionCountResponse> => {
      const body = ctx.body as { userId?: string; taskIds?: string[] } | undefined;
      const userId = resolveActor(ctx, body?.userId);
      if (!Array.isArray(body?.taskIds)) {
        throw createBadRequestError("taskIds dizisi zorunludur.");
      }
      const map = await repositories.studySessions.getBatchTaskQuestionCounts(userId, body!.taskIds);
      const counts: Record<string, number> = {};
      for (const [id, count] of map.entries()) counts[id] = count;
      return { counts };
    },
  );

  server.get(
    "/v1/internal/progress/study-daily-activity",
    async (ctx: RequestContext): Promise<StudyDailyActivityResponse> => {
      const userId = resolveActor(ctx, ctx.query?.userId);
      const through = ctx.query?.through;
      if (!through || !DATE_RE.test(through)) {
        throw createBadRequestError("through parametresi (YYYY-MM-DD) zorunludur.");
      }
      const activity = await repositories.studySessions.getDailyActivity(userId, through);
      return { activity };
    },
  );

  server.get(
    "/v1/internal/progress/day-session-totals",
    async (ctx: RequestContext): Promise<StudyDaySessionTotalsDto> => {
      const userId = resolveActor(ctx, ctx.query?.userId);
      const date = ctx.query?.date;
      if (!date || !DATE_RE.test(date)) {
        throw createBadRequestError("date parametresi (YYYY-MM-DD) zorunludur.");
      }
      return repositories.studySessions.getDaySessionTotals(userId, date);
    },
  );

  // ==========================================
  // AI CONTEXT
  // ==========================================

  server.get(
    "/v1/internal/progress/ai-context",
    async (ctx: RequestContext): Promise<ProgressAiContextDto> => {
      const userId = resolveActor(ctx, ctx.query?.userId);
      const today = ctx.query?.today && DATE_RE.test(ctx.query.today)
        ? ctx.query.today
        : new Date().toISOString().slice(0, 10);
      return repositories.system.getAiContext(userId, today);
    },
  );

  // ==========================================
  // CRON MASTERY & SR DEBT
  // ==========================================

  server.post(
    "/v1/internal/progress/cron/mastery",
    async (ctx: RequestContext): Promise<ProgressCronMasteryResponse> => {
      const body = ctx.body as { userId?: string } | undefined;
      const userId = resolveActor(ctx, body?.userId);
      return repositories.progress.runCronMastery(userId);
    },
  );

  server.get(
    "/v1/internal/progress/cron/sr-debt",
    async (ctx: RequestContext): Promise<ProgressCronSrDebtResponse> => {
      const userId = resolveActor(ctx, ctx.query?.userId);
      const today = ctx.query?.today && DATE_RE.test(ctx.query.today)
        ? ctx.query.today
        : new Date().toISOString().slice(0, 10);
      return repositories.sr.getSrDebt(userId, today);
    },
  );

  server.get(
    "/v1/internal/progress/cron/insight-inputs",
    async (ctx: RequestContext): Promise<ProgressCronInsightInputsResponse> => {
      const userId = resolveActor(ctx, ctx.query?.userId);
      const today = ctx.query?.today && DATE_RE.test(ctx.query.today)
        ? ctx.query.today
        : new Date().toISOString().slice(0, 10);
      return repositories.system.getCronInsightInputs(userId, today);
    },
  );

  server.get(
    "/v1/internal/progress/cron/candidates",
    async (ctx: RequestContext): Promise<ProgressPriorityCandidatesResponse> => {
      requireServiceAuth(ctx);
      const today = ctx.query?.today && DATE_RE.test(ctx.query.today)
        ? ctx.query.today
        : new Date().toISOString().slice(0, 10);
      const priorityUserIds = await repositories.system.getPriorityCandidates(today);
      return { priorityUserIds };
    },
  );
}

