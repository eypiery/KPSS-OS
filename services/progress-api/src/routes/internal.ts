/**
 * @fileoverview Internal Progress reads for daily_metrics / planner-closing flows.
 *
 * Each route accepts EITHER a user JWT (identity = verified sub) OR an internal
 * Stage-1 caller presenting an explicit identity plus its Progress pair
 * credential, or a temporary Stage-0 caller, with an explicit userId.
 */

import {
  ServiceError,
  createBadRequestError,
  isGetStudySessionSnapshotRequest,
  isReviewItemSnapshotLimit,
  isReviewItemSnapshotRequest,
  isStudySessionSnapshotLimit,
  type BatchTaskQuestionCountResponse,
  type GetStudySessionSnapshotRequest,
  type GetStudySessionSnapshotResponse,
  type ProgressAiContextDto,
  type ProgressCronInsightInputsResponse,
  type ProgressCronMasteryResponse,
  type ProgressCronSrDebtResponse,
  type ProgressPriorityCandidatesResponse,
  type ReviewItemSnapshotRequest,
  type ReviewItemSnapshotResponse,
  type StudyDailyActivityResponse,
  type StudyDaySessionTotalsDto,
} from "@kpss/contracts";
import {
  HttpServer,
  RequestContext,
  hasValidServiceAuth,
  requireAuthenticatedUser,
  type ServiceAuthPolicy,
  type ServiceAuthOptions,
} from "@kpss/service-core";
import type { ProgressRepositories } from "../domain/types.js";
import { requireProgressSnapshotCaller } from "./snapshot-caller-policy.js";
import {
  StudySessionSnapshotInvalidCursorError,
  StudySessionSnapshotStaleError,
} from "../domain/study-session-snapshot.js";
import {
  ReviewItemSnapshotInvalidCursorError,
  ReviewItemSnapshotStaleError,
} from "../domain/review-item-snapshot.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The opaque cursor bound of the neutral snapshot contract (`cursor.maxLength`). */
const SNAPSHOT_CURSOR_MAX_LENGTH = 512;

/** Parse + strictly validate the snapshot query string into the neutral request. */
function parseStudySessionSnapshotQuery(query: Record<string, string> | undefined): GetStudySessionSnapshotRequest {
  const q = query ?? {};
  const request: GetStudySessionSnapshotRequest = { userId: String(q.userId ?? "") };
  if (q.cursor !== undefined) {
    if (q.cursor.length < 1 || q.cursor.length > SNAPSHOT_CURSOR_MAX_LENGTH) {
      throw createBadRequestError("cursor geçersiz.");
    }
    request.cursor = q.cursor;
  }
  if (q.limit !== undefined) {
    const n = /^\d+$/.test(q.limit) ? Number(q.limit) : Number.NaN;
    if (!isStudySessionSnapshotLimit(n)) throw createBadRequestError("limit 1-200 arasında bir tam sayı olmalıdır.");
    request.limit = n;
  }
  if (!isGetStudySessionSnapshotRequest(request)) {
    throw createBadRequestError("userId (UUID) zorunludur.");
  }
  return request;
}

/** W4-N — parse + strictly validate the review-item snapshot query string (same shape as the study-session one). */
function parseReviewItemSnapshotQuery(query: Record<string, string> | undefined): ReviewItemSnapshotRequest {
  const q = query ?? {};
  const request: ReviewItemSnapshotRequest = { userId: String(q.userId ?? "") };
  if (q.cursor !== undefined) {
    if (q.cursor.length < 1 || q.cursor.length > SNAPSHOT_CURSOR_MAX_LENGTH) {
      throw createBadRequestError("cursor geçersiz.");
    }
    request.cursor = q.cursor;
  }
  if (q.limit !== undefined) {
    const n = /^\d+$/.test(q.limit) ? Number(q.limit) : Number.NaN;
    if (!isReviewItemSnapshotLimit(n)) throw createBadRequestError("limit 1-200 arasında bir tam sayı olmalıdır.");
    request.limit = n;
  }
  if (!isReviewItemSnapshotRequest(request)) {
    throw createBadRequestError("userId (UUID) zorunludur.");
  }
  return request;
}

/**
 * Transport mapping of the neutral snapshot outcomes onto the repository error
 * taxonomy (the neutral contract fixes NO status): SNAPSHOT_STALE -> CONFLICT,
 * INVALID_CURSOR -> BAD_REQUEST; the stable code travels as the error detail code.
 */
function mapStudySessionSnapshotError(err: unknown): unknown {
  if (err instanceof StudySessionSnapshotStaleError || err instanceof ReviewItemSnapshotStaleError) {
    return new ServiceError({
      code: "CONFLICT",
      statusCode: 409,
      message: err.message,
      details: [{ code: err.code, message: err.message }],
    });
  }
  if (err instanceof StudySessionSnapshotInvalidCursorError || err instanceof ReviewItemSnapshotInvalidCursorError) {
    return createBadRequestError(err.message, [{ field: "cursor", code: err.code, message: err.message }]);
  }
  return err;
}


export function registerInternalProgressRoutes(
  server: HttpServer,
  repositories: ProgressRepositories,
  serviceAuthPolicy: ServiceAuthPolicy,
): void {
  function resolveActor(ctx: RequestContext, explicitUserId?: unknown, authOptions?: ServiceAuthOptions): string {
    const servicePrincipal = hasValidServiceAuth(ctx, serviceAuthPolicy, authOptions);
    if (servicePrincipal) {
      if (typeof explicitUserId !== "string" || !explicitUserId.trim()) {
        throw createBadRequestError("Internal çağrı için geçerli userId zorunludur.");
      }
      return explicitUserId.trim();
    }
    return requireAuthenticatedUser(ctx).userId;
  }


  function requireSystemCaller(ctx: RequestContext): void {
    if (!hasValidServiceAuth(ctx, serviceAuthPolicy)) {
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
      const userId = resolveActor(ctx, ctx.query?.userId, { allowAiPlatformReadCaller: true });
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
      requireSystemCaller(ctx);
      const today = ctx.query?.today && DATE_RE.test(ctx.query.today)
        ? ctx.query.today
        : new Date().toISOString().slice(0, 10);
      const priorityUserIds = await repositories.system.getPriorityCandidates(today);
      return { priorityUserIds };
    },
  );

  // W4-A — the Progress-owned SOURCE SNAPSHOT of ONE learner's study sessions
  // (`progress.getStudySessionSnapshot` v1; PLATFORM_ARCHITECTURE §R10). INTERNAL
  // service-authenticated callers ONLY (the existing Progress workload authentication,
  // fail-closed — NOT the mixed user-JWT-or-service `resolveActor`): the learner is named
  // explicitly by the trusted projection / rebuild worker and is never taken from an
  // end-user JWT or an x-user-id style header. Never a browser / BFF route. Registered
  // only where the durable PostgreSQL source capability exists.
  //
  // W4-E — authentication alone is NOT enough: only the allowlisted Read API workload may
  // call it (`snapshot-caller-policy.ts`). Authorization runs BEFORE the query is parsed and
  // before the snapshot is read, so a denied caller learns nothing about the source state.
  const studySessionSource = repositories.studySessionSource;
  if (studySessionSource) {
    server.get(
      "/v1/internal/progress/study-sessions/snapshot",
      async (ctx: RequestContext): Promise<GetStudySessionSnapshotResponse> => {
        requireProgressSnapshotCaller(ctx, serviceAuthPolicy);
        const request = parseStudySessionSnapshotQuery(ctx.query);
        try {
          return await studySessionSource.getStudySessionSnapshot(request);
        } catch (err) {
          throw mapStudySessionSnapshotError(err);
        }
      },
    );
  }

  // W4-N — the Progress-owned SOURCE SNAPSHOT of ONE learner's live review items (`progress.getReviewItemSnapshot`
  // v1). Same caller policy (only the allowlisted read-api workload, authorized BEFORE the query is parsed), same
  // cursor / staleness / error shape (409 CONFLICT + SNAPSHOT_STALE, 400 BAD_REQUEST + INVALID_CURSOR) as the
  // study-session snapshot. Registered only where the durable PostgreSQL source capability exists.
  const reviewItemSource = repositories.reviewItemSource;
  if (reviewItemSource) {
    server.get(
      "/v1/internal/progress/review-items/snapshot",
      async (ctx: RequestContext): Promise<ReviewItemSnapshotResponse> => {
        requireProgressSnapshotCaller(ctx, serviceAuthPolicy);
        const request = parseReviewItemSnapshotQuery(ctx.query);
        try {
          return await reviewItemSource.getReviewItemSnapshot(request);
        } catch (err) {
          throw mapStudySessionSnapshotError(err);
        }
      },
    );
  }
}
