/**
 * @fileoverview Internal (service-authenticated) Progress reads.
 *
 * Trusted callers with no user JWT (e.g. the nightly planner-closing flow) that
 * legitimately supply an explicit userId. Guarded by `x-service-auth`
 * (PROGRESS_SERVICE_SECRET). Fail-closed when the secret is unset.
 */

import {
  createBadRequestError,
  type BatchTaskQuestionCountResponse,
  type InternalBatchTaskQuestionCountRequest,
  type StudyDailyActivityResponse,
} from "@kpss/contracts";
import { HttpServer, RequestContext, requireServiceAuth } from "@kpss/service-core";
import type { IStudySessionRepository } from "../domain/types.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function registerInternalProgressRoutes(
  server: HttpServer,
  repo: IStudySessionRepository,
  serviceSecret: string | undefined,
): void {
  server.post(
    "/v1/internal/progress/tasks/batch-total-questions",
    async (ctx: RequestContext): Promise<BatchTaskQuestionCountResponse> => {
      requireServiceAuth(ctx, serviceSecret);
      const body = ctx.body as Partial<InternalBatchTaskQuestionCountRequest> | undefined;
      if (typeof body?.userId !== "string" || !UUID_RE.test(body.userId)) {
        throw createBadRequestError("Geçerli userId zorunludur.");
      }
      if (!Array.isArray(body.taskIds)) {
        throw createBadRequestError("taskIds dizisi zorunludur.");
      }
      const map = await repo.getBatchTaskQuestionCounts(body.userId, body.taskIds);
      const counts: Record<string, number> = {};
      for (const [id, count] of map.entries()) counts[id] = count;
      return { counts };
    },
  );

  server.get(
    "/v1/internal/progress/study-daily-activity",
    async (ctx: RequestContext): Promise<StudyDailyActivityResponse> => {
      requireServiceAuth(ctx, serviceSecret);
      const userId = ctx.query?.userId;
      const through = ctx.query?.through;
      if (typeof userId !== "string" || !UUID_RE.test(userId)) {
        throw createBadRequestError("Geçerli userId zorunludur.");
      }
      if (!through || !DATE_RE.test(through)) {
        throw createBadRequestError("through parametresi (YYYY-MM-DD) zorunludur.");
      }
      const activity = await repo.getDailyActivity(userId, through);
      return { activity };
    },
  );
}
