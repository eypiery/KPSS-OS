/**
 * @fileoverview W9-B — `assessment.get-historical-results-baseline` v1 transport (WAVE9_EXECUTION_BRIEF T7, T8, T9):
 * `GET /v1/internal/exams/historical-results-baseline?afterUserId=&limit=` (limit 1..20, required; `afterUserId`
 * optional, strict UUID; any other query key rejected). Authorization runs FIRST
 * (`historical-results-baseline-caller-policy.ts`), so a denied caller learns nothing, not even whether its query was
 * well formed. Registered only where the PostgreSQL source exists. Read-only; no outbox event; no Preparation key in the
 * request or the response.
 */

import {
  ASSESSMENT_HISTORICAL_BASELINE_MAX_LIMIT,
  ASSESSMENT_HISTORICAL_BASELINE_MIN_LIMIT,
  ASSESSMENT_HISTORICAL_BASELINE_PATH,
  createBadRequestError,
  type GetHistoricalResultsBaselineRequestV1,
  type GetHistoricalResultsBaselineResponseV1,
} from "@kpss/contracts";
import type { HttpServer, RequestContext, ServiceAuthPolicy } from "@kpss/service-core";
import type { IHistoricalResultsBaselineSource } from "../domain/types.js";
import { requireAssessmentBaselineCaller } from "./historical-results-baseline-caller-policy.js";

export const HISTORICAL_RESULTS_BASELINE_PATH = ASSESSMENT_HISTORICAL_BASELINE_PATH;

const ALLOWED_QUERY_KEYS: ReadonlySet<string> = new Set(["afterUserId", "limit"]);
const STRICT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Strict query parsing (400 VALIDATION on any deviation). */
export function parseHistoricalResultsBaselineQuery(query: Record<string, string> | undefined): GetHistoricalResultsBaselineRequestV1 {
  const q = query ?? {};
  for (const key of Object.keys(q)) {
    if (!ALLOWED_QUERY_KEYS.has(key)) {
      throw createBadRequestError("Bilinmeyen sorgu parametresi.", [{ field: key, code: "UNKNOWN_PARAMETER", message: "Bilinmeyen sorgu parametresi." }]);
    }
  }
  const rawLimit = q.limit;
  const limit = rawLimit !== undefined && /^\d{1,3}$/.test(rawLimit) ? Number(rawLimit) : Number.NaN;
  if (!Number.isInteger(limit) || limit < ASSESSMENT_HISTORICAL_BASELINE_MIN_LIMIT || limit > ASSESSMENT_HISTORICAL_BASELINE_MAX_LIMIT) {
    throw createBadRequestError("limit 1-20 arasında bir tam sayı olmalıdır.", [{ field: "limit", code: "INVALID_LIMIT", message: "limit 1-20 arasında bir tam sayı olmalıdır." }]);
  }
  if (q.afterUserId === undefined) return { limit };
  if (!STRICT_UUID_RE.test(q.afterUserId)) {
    throw createBadRequestError("afterUserId geçerli bir UUID olmalıdır.", [{ field: "afterUserId", code: "INVALID_CURSOR", message: "afterUserId geçerli bir UUID olmalıdır." }]);
  }
  return { afterUserId: q.afterUserId.toLowerCase(), limit };
}

export function registerHistoricalResultsBaselineRoute(server: HttpServer, source: IHistoricalResultsBaselineSource, policy: ServiceAuthPolicy): void {
  server.get(HISTORICAL_RESULTS_BASELINE_PATH, async (ctx: RequestContext): Promise<GetHistoricalResultsBaselineResponseV1> => {
    requireAssessmentBaselineCaller(ctx, policy);
    const request = parseHistoricalResultsBaselineQuery(ctx.query);
    return source.listHistoricalResultsBaseline(request.afterUserId ?? null, request.limit);
  });
}
