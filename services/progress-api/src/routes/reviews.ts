/**
 * @fileoverview Spaced Repetition (Aralıklı Tekrar) REST routes (/v1/reviews).
 */

import {
  createBadRequestError,
  type ActiveReviewTopicIdsResponse,
  type DueReviewsSummaryDto,
  type SrReviewResult,
  type SubmitSrReviewRequest,
  type SubmitSrReviewResponse,
} from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { ISpacedRepetitionRepository } from "../domain/types.js";

export function registerReviewRoutes(server: HttpServer, repo: ISpacedRepetitionRepository): void {
  // GET /v1/reviews/active-topic-ids — distinct topic ids of ACTIVE konu SR items.
  server.get("/v1/reviews/active-topic-ids", async (ctx: RequestContext): Promise<ActiveReviewTopicIdsResponse> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const topicIds = await repo.listActiveTopicIds(userId);
    return { topicIds };
  });

  // GET /v1/reviews/due
  server.get("/v1/reviews/due", async (ctx: RequestContext): Promise<DueReviewsSummaryDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const today = ctx.query?.today || new Date().toISOString().slice(0, 10);

    const items = await repo.listDueReviews(userId, today);
    const overdue = items.filter((item) => item.nextReviewDate < today);

    return {
      dueTodayCount: items.length,
      overdueCount: overdue.length,
      totalActiveCount: items.length,
      items,
    };
  });

  // POST /v1/reviews/submit
  server.post("/v1/reviews/submit", async (ctx: RequestContext): Promise<SubmitSrReviewResponse> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const body = ctx.body as Partial<SubmitSrReviewRequest> | undefined;

    if (!body || !body.srItemId || !body.result) {
      throw createBadRequestError("Eksik veya geçersiz tekrar verisi.");
    }

    const result = body.result as SrReviewResult;
    if (result !== "unuttum" && result !== "kismen" && result !== "hatirladim") {
      throw createBadRequestError("Geçersiz tekrar sonucu ('unuttum', 'kismen', 'hatirladim').");
    }

    const today = new Date().toISOString().slice(0, 10);
    return repo.recordReview(userId, String(body.srItemId), result, today);
  });
}
