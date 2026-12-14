/**
 * @fileoverview W8-B — `planner.get-planner-baseline` v1 transport (WAVE8_EXECUTION_BRIEF T6):
 * `GET /v1/internal/planner/planner-baseline?afterUserId=&limit=` (limit 1..10, required; `afterUserId` optional,
 * strict UUID; any other query key rejected). Authorization runs FIRST (`planner-baseline-caller-policy.ts`), so a
 * denied caller learns nothing, not even whether its query was well formed. Registered only where the PostgreSQL source
 * exists. Read-only; no preparation key in the request or the response.
 */

import { createBadRequestError, PLANNER_BASELINE_PATH as CONTRACT_PLANNER_BASELINE_PATH } from "@kpss/contracts";
import type { HttpServer, RequestContext, ServiceAuthPolicy } from "@kpss/service-core";
import {
  PLANNER_BASELINE_MAX_LIMIT,
  PLANNER_BASELINE_MIN_LIMIT,
  type PlannerBaselinePage,
  type PlannerBaselineRequest,
  type PlannerBaselineSource,
} from "../domain/planner-legacy-values.js";
import { requirePlannerBaselineCaller } from "./planner-baseline-caller-policy.js";

export const PLANNER_BASELINE_PATH: typeof CONTRACT_PLANNER_BASELINE_PATH = CONTRACT_PLANNER_BASELINE_PATH;

const ALLOWED_QUERY_KEYS: ReadonlySet<string> = new Set(["afterUserId", "limit"]);
const STRICT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMIT_MESSAGE = `limit ${PLANNER_BASELINE_MIN_LIMIT}-${PLANNER_BASELINE_MAX_LIMIT} arasında bir tam sayı olmalıdır.`;

/** Strict query parsing (400 VALIDATION on any deviation). */
export function parsePlannerBaselineQuery(query: Record<string, string> | undefined): PlannerBaselineRequest {
  const q = query ?? {};
  for (const key of Object.keys(q)) {
    if (!ALLOWED_QUERY_KEYS.has(key)) {
      throw createBadRequestError("Bilinmeyen sorgu parametresi.", [{ field: key, code: "UNKNOWN_PARAMETER", message: "Bilinmeyen sorgu parametresi." }]);
    }
  }
  const rawLimit = q.limit;
  const limit = rawLimit !== undefined && /^\d{1,3}$/.test(rawLimit) ? Number(rawLimit) : Number.NaN;
  if (!Number.isInteger(limit) || limit < PLANNER_BASELINE_MIN_LIMIT || limit > PLANNER_BASELINE_MAX_LIMIT) {
    throw createBadRequestError(LIMIT_MESSAGE, [{ field: "limit", code: "INVALID_LIMIT", message: LIMIT_MESSAGE }]);
  }
  if (q.afterUserId === undefined) return { limit };
  if (!STRICT_UUID_RE.test(q.afterUserId)) {
    throw createBadRequestError("afterUserId geçerli bir UUID olmalıdır.", [{ field: "afterUserId", code: "INVALID_CURSOR", message: "afterUserId geçerli bir UUID olmalıdır." }]);
  }
  return { afterUserId: q.afterUserId.toLowerCase(), limit };
}

export function registerPlannerBaselineRoute(server: HttpServer, source: PlannerBaselineSource, policy: ServiceAuthPolicy): void {
  server.get(PLANNER_BASELINE_PATH, async (ctx: RequestContext): Promise<PlannerBaselinePage> => {
    requirePlannerBaselineCaller(ctx, policy);
    const request = parsePlannerBaselineQuery(ctx.query);
    return source.getPlannerBaselinePage(request);
  });
}
