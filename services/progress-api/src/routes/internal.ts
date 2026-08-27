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
  type StudyDailyActivityResponse,
  type StudyDaySessionTotalsDto,
} from "@kpss/contracts";
import {
  HttpServer,
  RequestContext,
  hasValidServiceAuth,
  requireAuthenticatedUser,
} from "@kpss/service-core";
import type { IStudySessionRepository } from "../domain/types.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function registerInternalProgressRoutes(
  server: HttpServer,
  repo: IStudySessionRepository,
  serviceSecret: string | undefined,
): void {
  function resolveActor(ctx: RequestContext, explicitUserId?: unknown): string {
    if (hasValidServiceAuth(ctx, serviceSecret)) {
      if (typeof explicitUserId !== "string" || !UUID_RE.test(explicitUserId)) {
        throw createBadRequestError("Internal çağrı için geçerli userId zorunludur.");
      }
      return explicitUserId;
    }
    return requireAuthenticatedUser(ctx).userId;
  }

  server.post(
    "/v1/internal/progress/tasks/batch-total-questions",
    async (ctx: RequestContext): Promise<BatchTaskQuestionCountResponse> => {
      const body = ctx.body as { userId?: string; taskIds?: string[] } | undefined;
      const userId = resolveActor(ctx, body?.userId);
      if (!Array.isArray(body?.taskIds)) {
        throw createBadRequestError("taskIds dizisi zorunludur.");
      }
      const map = await repo.getBatchTaskQuestionCounts(userId, body!.taskIds);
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
      const activity = await repo.getDailyActivity(userId, through);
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
      return repo.getDaySessionTotals(userId, date);
    },
  );
}
