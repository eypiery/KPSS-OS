/**
 * @fileoverview Internal service-authenticated insight routes (/v1/internal/insights).
 *
 * INSIGHTS-CUTOVER-A — consumed by the nightly cron orchestrator. Authenticate
 * via explicit workload caller identity plus its Analytics pair credential.
 * A normal user JWT alone can never reach these.
 */

import {
  createBadRequestError,
  type InsightsListResponse,
  type InsightsReconcileInternalRequest,
  type InsightsReconcileInternalResponse,
} from "@kpss/contracts";
import {
  HttpServer,
  type RequestContext,
  type ServiceAuthPolicy,
  requireServiceAuth,
} from "@kpss/service-core";
import type { IInsightsRepository } from "../domain/types.js";
import { mutationOptionsFromRequest } from "./insights-event-context.js";

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function registerInternalInsightRoutes(
  server: HttpServer,
  repo: IInsightsRepository,
  serviceAuthPolicy: ServiceAuthPolicy,
): void {
  // GET /v1/internal/insights/active?userId=... — active insights for the reconcile.
  server.get(
    "/v1/internal/insights/active",
    async (ctx: RequestContext): Promise<InsightsListResponse> => {
      requireServiceAuth(ctx, serviceAuthPolicy);
      const userId = ctx.query?.userId;
      if (!userId || !UUID_RE.test(userId)) {
        throw createBadRequestError("userId (UUID) query parametresi zorunludur.");
      }
      return { insights: await repo.listActiveInsights(userId) };
    },
  );

  // POST /v1/internal/insights/reconcile — one-shot nightly reconcile.
  server.post(
    "/v1/internal/insights/reconcile",
    async (ctx: RequestContext): Promise<InsightsReconcileInternalResponse> => {
      requireServiceAuth(ctx, serviceAuthPolicy);
      const body = ctx.body as Partial<InsightsReconcileInternalRequest> | undefined;
      if (!body?.userId || !UUID_RE.test(body.userId)) {
        throw createBadRequestError("userId (UUID) zorunludur.");
      }
      if (!Array.isArray(body.signals)) {
        throw createBadRequestError("signals dizisi zorunludur.");
      }
      const evaluatedTopicIds = Array.isArray(body.evaluatedTopicIds) ? body.evaluatedTopicIds : [];
      return repo.reconcileInsights(
        body.userId,
        { signals: body.signals, evaluatedTopicIds },
        mutationOptionsFromRequest(ctx),
      );
    },
  );
}
