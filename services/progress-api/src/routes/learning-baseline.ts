/**
 * @fileoverview W7-B — `progress.get-learning-baseline` v1 transport (WAVE7_EXECUTION_BRIEF T6):
 * `GET /v1/internal/progress/learning-baseline?afterUserId=&limit=` (limit 1..20, required; `afterUserId` optional,
 * strict UUID; any other query key rejected). Authorization runs FIRST (`learning-baseline-caller-policy.ts`), so a
 * denied caller learns nothing, not even whether its query was well formed. Registered only where the PostgreSQL source
 * exists. Read-only; no preparation key in the request or the response.
 */

import { createBadRequestError } from "@kpss/contracts";
import type { HttpServer, RequestContext, ServiceAuthPolicy } from "@kpss/service-core";
import {
  LEARNING_BASELINE_MAX_LIMIT,
  LEARNING_BASELINE_MIN_LIMIT,
  type LearningBaselinePage,
  type LearningBaselineRequest,
  type LearningBaselineSource,
} from "../domain/learning-legacy-values.js";
import { requireLearningBaselineCaller } from "./learning-baseline-caller-policy.js";

export const LEARNING_BASELINE_PATH = "/v1/internal/progress/learning-baseline";

const ALLOWED_QUERY_KEYS: ReadonlySet<string> = new Set(["afterUserId", "limit"]);
const STRICT_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Strict query parsing (400 VALIDATION on any deviation). */
export function parseLearningBaselineQuery(query: Record<string, string> | undefined): LearningBaselineRequest {
  const q = query ?? {};
  for (const key of Object.keys(q)) {
    if (!ALLOWED_QUERY_KEYS.has(key)) throw createBadRequestError("Bilinmeyen sorgu parametresi.", [{ field: key, code: "UNKNOWN_PARAMETER", message: "Bilinmeyen sorgu parametresi." }]);
  }
  const rawLimit = q.limit;
  const limit = rawLimit !== undefined && /^\d{1,3}$/.test(rawLimit) ? Number(rawLimit) : Number.NaN;
  if (!Number.isInteger(limit) || limit < LEARNING_BASELINE_MIN_LIMIT || limit > LEARNING_BASELINE_MAX_LIMIT) {
    throw createBadRequestError("limit 1-20 arasında bir tam sayı olmalıdır.", [{ field: "limit", code: "INVALID_LIMIT", message: "limit 1-20 arasında bir tam sayı olmalıdır." }]);
  }
  if (q.afterUserId === undefined) return { limit };
  if (!STRICT_UUID_RE.test(q.afterUserId)) {
    throw createBadRequestError("afterUserId geçerli bir UUID olmalıdır.", [{ field: "afterUserId", code: "INVALID_CURSOR", message: "afterUserId geçerli bir UUID olmalıdır." }]);
  }
  return { afterUserId: q.afterUserId.toLowerCase(), limit };
}

export function registerLearningBaselineRoute(server: HttpServer, source: LearningBaselineSource, policy: ServiceAuthPolicy): void {
  server.get(LEARNING_BASELINE_PATH, async (ctx: RequestContext): Promise<LearningBaselinePage> => {
    requireLearningBaselineCaller(ctx, policy);
    const request = parseLearningBaselineQuery(ctx.query);
    return source.getLearningBaselinePage(request);
  });
}
