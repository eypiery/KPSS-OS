/**
 * @fileoverview Planner REST Routes (/v1/planner).
 * Physical Isolation: user routes derive identity strictly from the verified JWT sub.
 * Internal routes (system/cron) authenticate with `x-service-auth` and may pass an explicit userId.
 */

import {
  createBadRequestError,
  createForbiddenError,
  createNotFoundError,
  type EnsureProgramProvisionedRequest,
  type EnsureProgramProvisionedResponse,
  type PlannerAppendTaskRequest,
  type PlannerDayMetricsInputDto,
  type PlannerDayStatesResponse,
  type PlannerPendingClosuresResponse,
  type PlannerProgramDayDto,
  type PlannerProgramExportDto,
  type PlannerProgramImportResponse,
  type PlannerCarryBlockedTasksResponse,
  type PlannerProgramOverviewDto,
  type PlannerRangeSummaryDto,
  type PlannerRangeTasksResponse,
  type PlannerReconcileTasksRequest,
  type PlannerReconcileTasksResponse,
  type PlannerTaskDto,
  type PlannerTodayDto,
  type SetTaskStatusRequest,
} from "@kpss/contracts";
import {
  HttpServer,
  RequestContext,
  hasValidServiceAuth,
  requireAuthenticatedUser,
  type ServiceAuthPolicy,
} from "@kpss/service-core";
import type { IPlannerClock } from "../domain/clock.js";
import type {
  IPlannerCurriculumProvider,
  IPlannerProgressProvider,
  IPlannerRepository,
  IPlannerSettingsProvider,
} from "../domain/types.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function registerPlannerRoutes(
  server: HttpServer,
  repository: IPlannerRepository,
  clock: IPlannerClock,
  curriculumProvider: IPlannerCurriculumProvider,
  settingsProvider: IPlannerSettingsProvider,
  progressProvider: IPlannerProgressProvider,
  serviceAuthPolicy: ServiceAuthPolicy,
): void {
  /**
   * Resolve the acting user: the verified JWT sub for user calls, or — for a
   * request presenting a valid workload pair credential — an explicit userId.
   * Never trusts an explicit userId without service authentication.
   */
  function resolveActor(
    ctx: RequestContext,
    explicitUserId?: unknown,
  ): { userId: string; authToken?: string } {
    const servicePrincipal = hasValidServiceAuth(ctx, serviceAuthPolicy);
    if (servicePrincipal) {
      if (typeof explicitUserId !== "string" || !UUID_RE.test(explicitUserId)) {
        throw createBadRequestError("Internal çağrı için geçerli userId zorunludur.");
      }
      return { userId: explicitUserId };
    }
    const { userId } = requireAuthenticatedUser(ctx);
    const authHeader = ctx.req.headers.authorization;
    const authToken = authHeader ? authHeader.replace(/^Bearer\s+/i, "") : undefined;
    return { userId, authToken };
  }

  // 1. Program Overview
  server.get("/v1/planner/program", async (ctx: RequestContext): Promise<PlannerProgramOverviewDto> => {
    const { userId } = resolveActor(ctx, ctx.query?.userId);
    return repository.getProgramOverview(userId);
  });

  // 2. Program Day Detail
  server.get("/v1/planner/program/:dayNumber", async (ctx: RequestContext): Promise<PlannerProgramDayDto> => {
    const { userId } = resolveActor(ctx, ctx.query?.userId);
    const dayNumber = Number.parseInt(ctx.params?.dayNumber || "", 10);
    if (Number.isNaN(dayNumber) || dayNumber < 1) {
      throw createBadRequestError("Geçersiz gün numarası.");
    }

    const day = await repository.getProgramDay(userId, dayNumber);
    if (!day) {
      throw createNotFoundError("Program günü bulunamadı.");
    }
    return day;
  });

  // 3. Today Focus
  server.get("/v1/planner/today", async (ctx: RequestContext): Promise<PlannerTodayDto> => {
    const { userId } = resolveActor(ctx, ctx.query?.userId);
    return repository.getToday(userId, clock.getToday());
  });

  // 4. Set Task Status
  server.post("/v1/planner/tasks/:id/status", async (ctx: RequestContext): Promise<PlannerTaskDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const taskId = ctx.params?.id;
    if (!taskId) {
      throw createBadRequestError("Geçersiz görev kimliği.");
    }

    const body = ctx.body as Partial<SetTaskStatusRequest> | undefined;
    if (!body || !body.status) {
      throw createBadRequestError("Görev durumu zorunludur.");
    }

    if (body.status !== "tamamlandi" && body.status !== "bekliyor" && body.status !== "iptal") {
      throw createBadRequestError("Geçersiz görev durumu.");
    }

    if (body.status === "iptal") {
      if (!body.cancelNote || typeof body.cancelNote !== "string" || body.cancelNote.trim().length === 0) {
        throw createBadRequestError("İptal gerekçesi zorunludur.");
      }
      if (body.cancelNote.length > 500) {
        throw createBadRequestError("İptal gerekçesi en fazla 500 karakter olabilir.");
      }
    }

    try {
      return await repository.setTaskStatus(userId, taskId, body as SetTaskStatusRequest);
    } catch {
      throw createNotFoundError("Görev bulunamadı.");
    }
  });

  // 5. Declare Rest Day
  server.post("/v1/planner/program-days/:id/rest", async (ctx: RequestContext): Promise<{ ok: boolean }> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const programDayId = ctx.params?.id;
    if (!programDayId) {
      throw createBadRequestError("Geçersiz program günü kimliği.");
    }

    try {
      await repository.declareRestDay(userId, programDayId);
      return { ok: true };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Dinlenme günü ilan edilemedi.";
      throw createBadRequestError(message);
    }
  });

  // 6. Ensure Program Provisioned
  server.post(
    "/v1/planner/provisioning/ensure",
    async (ctx: RequestContext): Promise<EnsureProgramProvisionedResponse> => {
      const { userId } = requireAuthenticatedUser(ctx);
      const body = ctx.body as Partial<EnsureProgramProvisionedRequest> | undefined;
      const provisioningDate = body?.provisioningDate || clock.getToday();

      const authHeader = ctx.req.headers.authorization;
      if (authHeader) {
        const token = authHeader.replace(/^Bearer\s+/i, "");
        await settingsProvider.ensureDefaultSettings(token).catch(() => {});
      }

      return repository.ensureProvisioned(userId, provisioningDate, curriculumProvider);
    },
  );

  // 7. Reconcile tasks after a Progress study-session mutation
  server.post(
    "/v1/planner/tasks/reconcile",
    async (ctx: RequestContext): Promise<PlannerReconcileTasksResponse> => {
      const body = ctx.body as (Partial<PlannerReconcileTasksRequest> & { userId?: string }) | undefined;
      const { userId, authToken } = resolveActor(ctx, body?.userId);

      if (!Array.isArray(body?.taskIds)) {
        throw createBadRequestError("taskIds dizisi zorunludur.");
      }
      return repository.reconcileTasks(userId, body!.taskIds, progressProvider, authToken);
    },
  );

  // 8. Planner-owned raw inputs for the daily_metrics resnapshot formula
  server.get(
    "/v1/planner/days/:date/metrics-input",
    async (ctx: RequestContext): Promise<PlannerDayMetricsInputDto> => {
      const date = ctx.params?.date;
      if (!date || !DATE_RE.test(date)) {
        throw createBadRequestError("Geçersiz tarih.");
      }
      const { userId } = resolveActor(ctx, ctx.query?.userId);
      return repository.getDayMetricsInput(userId, date);
    },
  );

  // 9. Planner-owned per-day state history for the streak sub-formula
  server.get(
    "/v1/planner/day-states",
    async (ctx: RequestContext): Promise<PlannerDayStatesResponse> => {
      const through = ctx.query?.through;
      if (!through || !DATE_RE.test(through)) {
        throw createBadRequestError("through parametresi (YYYY-MM-DD) zorunludur.");
      }
      const { userId } = resolveActor(ctx, ctx.query?.userId);
      const states = await repository.getDayStates(userId, through);
      return { states };
    },
  );

  // 9b. Aggregate Planner-owned task counts over a date range
  server.get(
    "/v1/planner/range-summary",
    async (ctx: RequestContext): Promise<PlannerRangeSummaryDto> => {
      const from = ctx.query?.from;
      const to = ctx.query?.to;
      if (!from || !DATE_RE.test(from) || !to || !DATE_RE.test(to)) {
        throw createBadRequestError("from ve to (YYYY-MM-DD) zorunludur.");
      }
      const { userId } = resolveActor(ctx, ctx.query?.userId);
      return repository.getRangeSummary(userId, from, to);
    },
  );

  // 9c. Planner-owned task list over a date range (report loaders)
  server.get(
    "/v1/planner/range-tasks",
    async (ctx: RequestContext): Promise<PlannerRangeTasksResponse> => {
      const from = ctx.query?.from;
      const to = ctx.query?.to;
      if (!from || !DATE_RE.test(from) || !to || !DATE_RE.test(to)) {
        throw createBadRequestError("from ve to (YYYY-MM-DD) zorunludur.");
      }
      const { userId } = resolveActor(ctx, ctx.query?.userId);
      const tasks = await repository.getRangeTasks(userId, from, to);
      return { tasks };
    },
  );

  // 9d. Tasks currently blocked by the carry ceiling (nightly insight input)
  server.get(
    "/v1/planner/carry-blocked-tasks",
    async (ctx: RequestContext): Promise<PlannerCarryBlockedTasksResponse> => {
      const { userId, authToken } = resolveActor(ctx, ctx.query?.userId);
      const tasks = await repository.getCarryBlockedTasks(userId, progressProvider, authToken);
      return { tasks };
    },
  );

  // 10. Append a Planner-owned task (e.g. exam-analysis task)
  server.post("/v1/planner/tasks/append", async (ctx: RequestContext): Promise<PlannerTaskDto> => {
    const body = ctx.body as (Partial<PlannerAppendTaskRequest> & { userId?: string }) | undefined;
    const { userId } = resolveActor(ctx, body?.userId);

    if (!body?.type || !body?.title || typeof body.title !== "string" || body.title.trim().length === 0) {
      throw createBadRequestError("type ve title zorunludur.");
    }
    if (body.date && !DATE_RE.test(body.date)) {
      throw createBadRequestError("Geçersiz tarih.");
    }

    try {
      return await repository.appendTask(userId, clock.getToday(), body as PlannerAppendTaskRequest);
    } catch (err) {
      throw createBadRequestError(err instanceof Error ? err.message : "Görev eklenemedi.");
    }
  });

  // 11. User-scoped program export (backup)
  server.get("/v1/planner/export", async (ctx: RequestContext): Promise<PlannerProgramExportDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    return repository.exportProgram(userId);
  });

  // 12. User-scoped program import (restore)
  server.post(
    "/v1/planner/import",
    async (ctx: RequestContext): Promise<PlannerProgramImportResponse> => {
      const { userId } = requireAuthenticatedUser(ctx);
      const body = ctx.body as { days?: PlannerProgramDayDto[] } | undefined;
      if (!Array.isArray(body?.days)) {
        throw createBadRequestError("days dizisi zorunludur.");
      }
      return repository.importProgram(userId, body!.days);
    },
  );

  // 13. Internal Carryover (user JWT OR workload principal + userId)
  server.post(
    "/v1/internal/planner/closing/:date/carryover",
    async (ctx: RequestContext): Promise<{ carriedCount: number }> => {
      const closingDate = ctx.params?.date;
      if (!closingDate || !DATE_RE.test(closingDate)) {
        throw createBadRequestError("Geçersiz kapanış tarihi.");
      }
      const body = ctx.body as { userId?: string } | undefined;
      const { userId, authToken } = resolveActor(ctx, body?.userId ?? ctx.query?.userId);

      const carriedCount = await repository.carryOverPendingTasks(
        userId,
        closingDate,
        progressProvider,
        authToken,
      );
      return { carriedCount };
    },
  );

  // 14. Internal Seal Day (user JWT OR workload principal + userId)
  server.post(
    "/v1/internal/planner/closing/:date/seal",
    async (ctx: RequestContext): Promise<{ sealed: boolean }> => {
      const closingDate = ctx.params?.date;
      if (!closingDate || !DATE_RE.test(closingDate)) {
        throw createBadRequestError("Geçersiz kapanış tarihi.");
      }
      const body = ctx.body as { userId?: string } | undefined;
      const { userId } = resolveActor(ctx, body?.userId ?? ctx.query?.userId);

      const sealed = await repository.sealDay(userId, closingDate);
      return { sealed };
    },
  );

  // 15b. Internal nightly-closing backlog discovery (cross-user; workload principal only)
  server.get(
    "/v1/internal/planner/pending-closures",
    async (ctx: RequestContext): Promise<PlannerPendingClosuresResponse> => {
      if (!hasValidServiceAuth(ctx, serviceAuthPolicy)) {
        throw createForbiddenError("Internal endpoint requires service authentication.");
      }
      const perUserLimit = Number.parseInt(ctx.query?.perUserLimit ?? "", 10);
      const totalLimit = Number.parseInt(ctx.query?.totalLimit ?? "", 10);
      if (!Number.isInteger(perUserLimit) || perUserLimit < 1 || perUserLimit > 100) {
        throw createBadRequestError("perUserLimit (1-100) zorunludur.");
      }
      if (!Number.isInteger(totalLimit) || totalLimit < 1 || totalLimit > 1000) {
        throw createBadRequestError("totalLimit (1-1000) zorunludur.");
      }
      const items = await repository.getPendingClosures(clock.getToday(), perUserLimit, totalLimit);
      return { items };
    },
  );

  // 15. Internal Declare Rest Day (system flows only — requires workload principal)
  server.post(
    "/v1/internal/planner/program-days/:id/rest",
    async (ctx: RequestContext): Promise<{ ok: boolean }> => {
      if (!hasValidServiceAuth(ctx, serviceAuthPolicy)) {
        throw createForbiddenError("Internal endpoint requires service authentication.");
      }
      const programDayId = ctx.params?.id;
      const body = ctx.body as { userId?: string } | undefined;
      if (!programDayId || typeof body?.userId !== "string" || !UUID_RE.test(body.userId)) {
        throw createBadRequestError("programDayId ve userId zorunludur.");
      }
      try {
        await repository.declareRestDay(body.userId, programDayId);
        return { ok: true };
      } catch (err) {
        throw createBadRequestError(err instanceof Error ? err.message : "Dinlenme günü ilan edilemedi.");
      }
    },
  );
}
