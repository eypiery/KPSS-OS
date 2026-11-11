/**
 * @fileoverview Spaced Repetition (Aralıklı Tekrar) REST routes (/v1/reviews).
 */

import {
  createBadRequestError,
  createCausalWriteRecorder,
  generated,
  withCausalWrite,
  type WithCausalWrite,
  type ActiveReviewTopicIdsResponse,
  type DueReviewsSummaryDto,
  type SrReviewResult,
  type SubmitSrReviewRequest,
  type SubmitSrReviewResponse,
} from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { ISpacedRepetitionRepository } from "../domain/types.js";
import { mutationOptionsFromRequest } from "./study-session-event-context.js";

/**
 * M9.1 / M11 shadow consumption (roadmap §M9.1, DEV_READY Wave 1).
 *
 * progress-api is the representative Node shadow consumer for the neutral
 * contract pipeline: this route file already imports the hand-written
 * `SubmitSrReviewResponse` / `DueReviewsSummaryDto` types from `@kpss/contracts`,
 * and its owning domain (Learning / SR) is a canonical cross-runtime boundary
 * (Spring §C5 target). The `satisfies` checks below compile the
 * JSON-Schema-generated types alongside the authoritative hand-written ones with
 * zero runtime effect and zero authority change — the hand-written types stay in
 * force during the transition; full structural parity is proven in
 * `packages/contracts/src/__tests__/neutral-contracts.test.ts`.
 */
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

    const summary = {
      dueTodayCount: items.length,
      overdueCount: overdue.length,
      totalActiveCount: items.length,
      items,
    } satisfies DueReviewsSummaryDto;

    // M9.1 shadow: the generated neutral-IDL response type must accept the exact
    // shape this route already returns. Compile-time only.
    summary satisfies generated.GetDueReviewsSummaryResponse;

    return summary;
  });

  // POST /v1/reviews/submit
  // W4-R: additively reports `causal` (the item's `review.item.changed` event) — the neutral response type is unchanged.
  server.post("/v1/reviews/submit", async (ctx: RequestContext): Promise<WithCausalWrite<SubmitSrReviewResponse>> => {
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
    // W4-N — the request lineage is stamped on the item's `review.item.changed` event.
    const causal = createCausalWriteRecorder();
    const response = await repo.recordReview(userId, String(body.srItemId), result, today, mutationOptionsFromRequest(ctx, causal));

    // M9.1 shadow: the generated neutral-IDL response type must accept the exact
    // shape this route already returns. Compile-time only.
    response satisfies generated.SubmitSrReviewResponse;

    return withCausalWrite(response, causal);
  });
}
