/**
 * @fileoverview Settings REST routes (/v1/settings).
 * Physical Isolation: User identity derived strictly from verified JWT sub.
 *
 * SETTINGS-CUTOVER-A — adds export (backup) and import (restore) routes.
 *
 * W11-P: export/import keep the `SettingsBackupDto` / `SettingsImportRequest`
 * shapes; the repository reads and writes the scheduler markers through the
 * separate scheduler-state table. The import still accepts the markers from
 * the user-scoped body (C7 recorded, not fixed: `W11-HUM-C7`, D-W11-16).
 */

import {
  createBadRequestError,
  createNotFoundError,
  type CreateDefaultSettingsRequest,
  type SettingsBackupDto,
  type SettingsImportRequest,
  type UpdateSettingsRequest,
  type UserSettingsDto,
} from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { ISettingsRepository } from "../domain/types.js";

export function registerSettingsRoutes(server: HttpServer, repo: ISettingsRepository): void {
  // GET /v1/settings
  server.get("/v1/settings", async (ctx: RequestContext): Promise<UserSettingsDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const settings = await repo.getSettings(userId);
    if (!settings) {
      throw createNotFoundError("Kullanıcı ayarları bulunamadı.");
    }
    return settings;
  });

  // PUT /v1/settings
  server.put("/v1/settings", async (ctx: RequestContext): Promise<UserSettingsDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = ctx.body as Partial<UpdateSettingsRequest> | undefined;

    if (!body) {
      throw createBadRequestError("Geçersiz ayar verisi.");
    }

    if (!body.examDate || typeof body.examDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.examDate)) {
      throw createBadRequestError("Geçerli bir sınav tarihi girin (YYYY-MM-DD).");
    }

    if (
      typeof body.targetNetTotal !== "number" ||
      Number.isNaN(body.targetNetTotal) ||
      body.targetNetTotal < 0 ||
      body.targetNetTotal > 120
    ) {
      throw createBadRequestError("Hedef net 0 ile 120 arasında olmalıdır.");
    }

    if (
      typeof body.dailyReviewCap !== "number" ||
      !Number.isInteger(body.dailyReviewCap) ||
      body.dailyReviewCap < 10 ||
      body.dailyReviewCap > 100
    ) {
      throw createBadRequestError("SR günlük tavanı 10 ile 100 arasında bir tam sayı olmalıdır.");
    }

    if (
      typeof body.srDebtThreshold !== "number" ||
      !Number.isInteger(body.srDebtThreshold) ||
      body.srDebtThreshold < 0
    ) {
      throw createBadRequestError("SR borç eşiği 0 veya daha büyük bir tam sayı olmalıdır.");
    }

    if (body.theme !== "dark" && body.theme !== "light") {
      throw createBadRequestError("Geçersiz tema (yalnızca 'dark' veya 'light').");
    }

    const targetNets = body.targetNets ?? {};
    for (const [subjId, netVal] of Object.entries(targetNets)) {
      if (typeof netVal !== "number" || Number.isNaN(netVal) || netVal < 0 || netVal > 120) {
        throw createBadRequestError(`Geçersiz ders hedef net değeri (${subjId}): 0-120 arasında olmalıdır.`);
      }
    }

    try {
      return await repo.updateSettings(userId, {
        examDate: body.examDate,
        targetNetTotal: body.targetNetTotal,
        targetNets,
        dailyReviewCap: body.dailyReviewCap,
        srDebtThreshold: body.srDebtThreshold,
        theme: body.theme,
      });
    } catch {
      throw createNotFoundError("Ayarlar bulunamadı.");
    }
  });

  // POST /v1/settings/default
  server.post("/v1/settings/default", async (ctx: RequestContext): Promise<UserSettingsDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = ctx.body as Partial<CreateDefaultSettingsRequest> | undefined;

    return await repo.createDefaultSettings(userId, body);
  });

  // GET /v1/settings/export — full settings row for backup (user-scoped)
  server.get("/v1/settings/export", async (ctx: RequestContext): Promise<SettingsBackupDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const backup = await repo.exportSettings(userId);
    if (!backup) {
      throw createNotFoundError("Kullanıcı ayarları bulunamadı.");
    }
    return backup;
  });

  // PUT /v1/settings/import — full settings row restore (user-scoped, transactional)
  server.put("/v1/settings/import", async (ctx: RequestContext): Promise<SettingsBackupDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = ctx.body as Partial<SettingsImportRequest> | undefined;

    if (!body) {
      throw createBadRequestError("Geçersiz içe aktarma verisi.");
    }

    if (!body.examDate || typeof body.examDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.examDate)) {
      throw createBadRequestError("Geçerli bir sınav tarihi girin (YYYY-MM-DD).");
    }

    if (typeof body.targetNetTotal !== "number" || Number.isNaN(body.targetNetTotal) || body.targetNetTotal < 0) {
      throw createBadRequestError("Hedef net geçerli bir sayı olmalıdır.");
    }

    if (!body.targetNets || typeof body.targetNets !== "object") {
      throw createBadRequestError("targetNets nesnesi zorunludur.");
    }

    if (typeof body.dailyReviewCap !== "number" || !Number.isInteger(body.dailyReviewCap) || body.dailyReviewCap < 1) {
      throw createBadRequestError("dailyReviewCap geçerli bir tam sayı olmalıdır.");
    }

    if (typeof body.srDebtThreshold !== "number" || !Number.isInteger(body.srDebtThreshold) || body.srDebtThreshold < 0) {
      throw createBadRequestError("srDebtThreshold 0 veya daha büyük bir tam sayı olmalıdır.");
    }

    if (body.theme !== "dark" && body.theme !== "light") {
      throw createBadRequestError("Geçersiz tema (yalnızca 'dark' veya 'light').");
    }

    return await repo.importSettings(userId, {
      examDate: body.examDate,
      targetNetTotal: body.targetNetTotal,
      targetNets: body.targetNets,
      dailyReviewCap: body.dailyReviewCap,
      srDebtThreshold: body.srDebtThreshold,
      theme: body.theme,
      lastRefreshDate: body.lastRefreshDate ?? null,
      lastRefreshAttemptAt: body.lastRefreshAttemptAt ?? null,
    });
  });
}
