/**
 * @fileoverview Insights REST routes (/v1/insights).
 *
 * INSIGHTS-CUTOVER-A — `/v1/insights*` now serves the persisted rule-engine
 * insights (dashboard strip, mark-read / archive, backup) from the dedicated
 * Analytics database. The computed "learning suggestions" read-model moved to
 * `/v1/insights/learning`.
 */

import {
  createBadRequestError,
  createCausalWriteRecorder,
  createNotFoundError,
  withCausalWrite,
  type WithCausalWrite,
  type InsightMutationResponse,
  type InsightsBackupDto,
  type InsightsImportRequest,
  type InsightsImportResponse,
  type InsightsListResponse,
  type LearningInsightsResponse,
} from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { IAnalyticsReader, IInsightsRepository } from "../domain/types.js";
import { mutationOptionsFromRequest } from "./insights-event-context.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const STATUSES = new Set(["aktif", "okundu", "cozuldu", "arsiv"]);

export function registerInsightRoutes(
  server: HttpServer,
  reader: IAnalyticsReader,
  repo: IInsightsRepository,
): void {
  // Computed learning-suggestion read-model (derived from Progress).
  server.get("/v1/insights/learning", async (ctx: RequestContext): Promise<LearningInsightsResponse> => {
    const { userId } = requireAuthenticatedUser(ctx);
    return reader.getInsights(userId, ctx.req.headers.authorization);
  });

  // Persisted active-insight strip — highest severity first, then newest.
  server.get("/v1/insights/active", async (ctx: RequestContext): Promise<InsightsListResponse> => {
    const { userId } = requireAuthenticatedUser(ctx);
    return { insights: await repo.listActiveInsights(userId) };
  });

  // User-scoped export of the persisted insights (backup).
  server.get("/v1/insights/export", async (ctx: RequestContext): Promise<InsightsBackupDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    return repo.exportBackup(userId);
  });

  // Persisted insight list (optionally filtered by status / created_at range).
  server.get("/v1/insights", async (ctx: RequestContext): Promise<InsightsListResponse> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const status = ctx.query?.status;
    const from = ctx.query?.from;
    const to = ctx.query?.to;
    if (status && !STATUSES.has(status)) throw createBadRequestError("Geçersiz durum.");
    if (from && !DATE_RE.test(from)) throw createBadRequestError("from (YYYY-MM-DD) geçersiz.");
    if (to && !DATE_RE.test(to)) throw createBadRequestError("to (YYYY-MM-DD) geçersiz.");
    const limit = ctx.query?.limit ? Number.parseInt(ctx.query.limit, 10) : undefined;

    const insights = await repo.listInsights(userId, {
      status: status as InsightsListResponse["insights"][number]["status"] | undefined,
      from,
      to,
      limit: Number.isFinite(limit) ? limit : undefined,
      orderBySeverity: ctx.query?.orderBySeverity === "1" || Boolean(from || to),
    });
    return { insights };
  });

  // Restore the persisted insights slice (user-scoped, transactional).
  server.put("/v1/insights/import", async (ctx: RequestContext): Promise<InsightsImportResponse> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = ctx.body as InsightsImportRequest | undefined;
    if (!body || !Array.isArray(body.insights)) {
      throw createBadRequestError("insights dizisi zorunludur.");
    }
    return repo.importBackup(userId, { insights: body.insights }, mutationOptionsFromRequest(ctx));
  });

  server.get("/v1/insights/:id", async (ctx: RequestContext) => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id ?? "";
    if (!UUID_RE.test(id)) throw createBadRequestError("Geçersiz içgörü kimliği.");
    const insight = await repo.getInsight(userId, id);
    if (!insight) throw createNotFoundError("İçgörü bulunamadı.");
    return insight;
  });

  // W4-R: mark-read / archive additively report `causal` (the last `insight.changed` event the write committed; none
  // when the insight was already in that status).
  server.post("/v1/insights/:id/read", async (ctx: RequestContext): Promise<WithCausalWrite<InsightMutationResponse>> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id ?? "";
    if (!UUID_RE.test(id)) throw createBadRequestError("Geçersiz içgörü kimliği.");
    const causal = createCausalWriteRecorder();
    const ok = await repo.markInsightRead(userId, id, undefined, mutationOptionsFromRequest(ctx, causal));
    if (!ok) throw createNotFoundError("İçgörü bulunamadı.");
    return withCausalWrite({ ok: true }, causal);
  });

  server.post("/v1/insights/:id/archive", async (ctx: RequestContext): Promise<WithCausalWrite<InsightMutationResponse>> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id ?? "";
    if (!UUID_RE.test(id)) throw createBadRequestError("Geçersiz içgörü kimliği.");
    const causal = createCausalWriteRecorder();
    const ok = await repo.archiveInsight(userId, id, undefined, mutationOptionsFromRequest(ctx, causal));
    if (!ok) throw createNotFoundError("İçgörü bulunamadı.");
    return withCausalWrite({ ok: true }, causal);
  });
}
