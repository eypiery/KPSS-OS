/**
 * @fileoverview Planner REST Routes (/v1/planner).
 * Physical Isolation: Identity derived strictly from verified JWT sub.
 */

import {
  createBadRequestError,
  createNotFoundError,
  type EnsureProgramProvisionedRequest,
  type EnsureProgramProvisionedResponse,
  type PlannerProgramDayDto,
  type PlannerProgramOverviewDto,
  type PlannerTaskDto,
  type PlannerTodayDto,
  type SetTaskStatusRequest,
} from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { IPlannerClock } from "../domain/clock.js";
import type {
  IPlannerCurriculumProvider,
  IPlannerProgressProvider,
  IPlannerRepository,
  IPlannerSettingsProvider,
} from "../domain/types.js";

export function registerPlannerRoutes(
  server: HttpServer,
  repository: IPlannerRepository,
  clock: IPlannerClock,
  curriculumProvider: IPlannerCurriculumProvider,
  settingsProvider: IPlannerSettingsProvider,
  progressProvider: IPlannerProgressProvider,
): void {
  // 1. Program Overview
  server.get("/v1/planner/program", async (ctx: RequestContext): Promise<PlannerProgramOverviewDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    return repository.getProgramOverview(userId);
  });

  // 2. Program Day Detail
  server.get("/v1/planner/program/:dayNumber", async (ctx: RequestContext): Promise<PlannerProgramDayDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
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
    const { userId } = requireAuthenticatedUser(ctx);
    const todayStr = clock.getToday();
    return repository.getToday(userId, todayStr);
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

      // Ensure default settings via Settings Seam
      const authHeader = ctx.req.headers.authorization;
      if (authHeader) {
        const token = authHeader.replace(/^Bearer\s+/i, "");
        await settingsProvider.ensureDefaultSettings(token).catch(() => {});
      }

      return repository.ensureProvisioned(userId, provisioningDate, curriculumProvider);
    },
  );

  // 7. Internal Carryover
  server.post(
    "/v1/internal/planner/closing/:date/carryover",
    async (ctx: RequestContext): Promise<{ carriedCount: number }> => {
      const { userId } = requireAuthenticatedUser(ctx);
      const closingDate = ctx.params?.date;
      if (!closingDate || !/^\d{4}-\d{2}-\d{2}$/.test(closingDate)) {
        throw createBadRequestError("Geçersiz kapanış tarihi.");
      }

      const authHeader = ctx.req.headers.authorization;
      const token = authHeader ? authHeader.replace(/^Bearer\s+/i, "") : undefined;

      const carriedCount = await repository.carryOverPendingTasks(
        userId,
        closingDate,
        progressProvider,
        token,
      );
      return { carriedCount };
    },
  );

  // 8. Internal Seal Day
  server.post(
    "/v1/internal/planner/closing/:date/seal",
    async (ctx: RequestContext): Promise<{ sealed: boolean }> => {
      const { userId } = requireAuthenticatedUser(ctx);
      const closingDate = ctx.params?.date;
      if (!closingDate || !/^\d{4}-\d{2}-\d{2}$/.test(closingDate)) {
        throw createBadRequestError("Geçersiz kapanış tarihi.");
      }

      const sealed = await repository.sealDay(userId, closingDate);
      return { sealed };
    },
  );
}
