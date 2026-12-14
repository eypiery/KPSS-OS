/**
 * @fileoverview Internal service-authenticated routes for Settings API.
 *
 * SETTINGS-CUTOVER-A — these routes are consumed by the nightly cron
 * orchestrator and the data backup/restore pipeline. They authenticate via
 * an explicit workload caller plus its Settings pair credential.
 *
 * Routes:
 *   POST /v1/internal/settings/refresh-candidates — bounded/fair windowing
 *   POST /v1/internal/settings/refresh-attempt    — stamp attempt marker
 *   POST /v1/internal/settings/refresh-success    — stamp success marker
 *   GET  /v1/internal/settings/refresh-markers     — read markers for one user
 *
 * W11-P (WAVE11 D-W11-1): the four refresh routes read and write only the
 * separate scheduler-state store (`repo.refreshSchedule`, table
 * `public.settings_refresh_schedule`); request validation and
 * response shapes are byte-identical to the pre-split routes.
 */

import {
  createBadRequestError,
  createNotFoundError,
  type SettingsRefreshCandidatesRequest,
  type SettingsRefreshCandidatesResponse,
  type SettingsRefreshMarkersDto,
  type UserSettingsDto,
} from "@kpss/contracts";
import {
  HttpServer,
  RequestContext,
  createServiceAuthPolicy,
  requireServiceAuth,
} from "@kpss/service-core";
import type { SettingsApiConfig } from "../config.js";
import type { ISettingsRepository } from "../domain/types.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function registerInternalRoutes(
  server: HttpServer,
  config: SettingsApiConfig,
  repo: ISettingsRepository,
): void {
  const serviceAuthPolicy = createServiceAuthPolicy({
    registryJson: config.serviceAuthCallersJson,
    legacySecret: config.serviceSecret,
    configName: "SETTINGS_SERVICE_AUTH_CALLERS_JSON",
  });
  const schedule = repo.refreshSchedule;

  // POST /v1/internal/settings/refresh-candidates
  server.post(
    "/v1/internal/settings/refresh-candidates",
    async (ctx: RequestContext): Promise<SettingsRefreshCandidatesResponse> => {
      requireServiceAuth(ctx, serviceAuthPolicy);
      const body = ctx.body as Partial<SettingsRefreshCandidatesRequest> | undefined;

      if (!body) {
        throw createBadRequestError("Request body zorunludur.");
      }
      if (!body.today || !DATE_RE.test(body.today)) {
        throw createBadRequestError("today parametresi (YYYY-MM-DD) zorunludur.");
      }
      if (!Array.isArray(body.priorityUserIds)) {
        throw createBadRequestError("priorityUserIds dizisi zorunludur.");
      }
      if (body.priorityUserIds.some((userId) => typeof userId !== "string" || !UUID_RE.test(userId))) {
        throw createBadRequestError("priorityUserIds yalnızca UUID değerleri içermelidir.");
      }
      if (typeof body.priorityLimit !== "number" || body.priorityLimit < 0) {
        throw createBadRequestError("priorityLimit pozitif bir sayı olmalıdır.");
      }
      if (typeof body.totalLimit !== "number" || body.totalLimit < 0) {
        throw createBadRequestError("totalLimit pozitif bir sayı olmalıdır.");
      }

      const userIds = await schedule.getRefreshCandidates({
        today: body.today,
        priorityUserIds: body.priorityUserIds,
        priorityLimit: body.priorityLimit,
        totalLimit: body.totalLimit,
      });

      return { userIds };
    },
  );

  // POST /v1/internal/settings/refresh-attempt
  server.post(
    "/v1/internal/settings/refresh-attempt",
    async (ctx: RequestContext): Promise<{ ok: true }> => {
      requireServiceAuth(ctx, serviceAuthPolicy);
      const body = ctx.body as { userId?: string } | undefined;

      if (!body?.userId || !UUID_RE.test(body.userId)) {
        throw createBadRequestError("userId (UUID) zorunludur.");
      }

      await schedule.markRefreshAttempt(body.userId);
      return { ok: true };
    },
  );

  // POST /v1/internal/settings/refresh-success
  server.post(
    "/v1/internal/settings/refresh-success",
    async (ctx: RequestContext): Promise<{ ok: true }> => {
      requireServiceAuth(ctx, serviceAuthPolicy);
      const body = ctx.body as { userId?: string; date?: string } | undefined;

      if (!body?.userId || !UUID_RE.test(body.userId)) {
        throw createBadRequestError("userId (UUID) zorunludur.");
      }
      if (!body?.date || !DATE_RE.test(body.date)) {
        throw createBadRequestError("date parametresi (YYYY-MM-DD) zorunludur.");
      }

      await schedule.markRefreshSuccess(body.userId, body.date);
      return { ok: true };
    },
  );

  // GET /v1/internal/settings/refresh-markers?userId=...
  server.get(
    "/v1/internal/settings/refresh-markers",
    async (ctx: RequestContext): Promise<SettingsRefreshMarkersDto> => {
      requireServiceAuth(ctx, serviceAuthPolicy);
      const userId = ctx.query?.userId;

      if (!userId || !UUID_RE.test(userId)) {
        throw createBadRequestError("userId (UUID) query parametresi zorunludur.");
      }

      const markers = await schedule.getRefreshMarkers(userId);
      return markers ?? { lastRefreshDate: null, lastRefreshAttemptAt: null };
    },
  );

  // GET /v1/internal/settings/user?userId=...
  server.get(
    "/v1/internal/settings/user",
    async (ctx: RequestContext): Promise<UserSettingsDto> => {
      requireServiceAuth(ctx, serviceAuthPolicy, { allowAiPlatformReadCaller: true });
      const userId = ctx.query?.userId;

      if (!userId || !UUID_RE.test(userId)) {
        throw createBadRequestError("userId (UUID) query parametresi zorunludur.");
      }

      const settings = await repo.getSettings(userId);
      if (!settings) {
        throw createNotFoundError("Kullanıcı ayarları bulunamadı.");
      }
      return settings;
    },
  );
}
