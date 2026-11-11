/**
 * @fileoverview W4-N — the Analytics-owned SOURCE SNAPSHOT route (`analytics.getInsightSnapshot` v1,
 * docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2; PLATFORM_ARCHITECTURE §R10):
 * `GET /v1/internal/insights/snapshot?userId=&cursor=&limit=`. Mirrors the Exams `routes/exam-snapshot.ts` (W4-M).
 *
 * INTERNAL, service-to-service ONLY: the allowlisted `read-api` workload authenticated through the existing
 * `ANALYTICS_SERVICE_AUTH_CALLERS_JSON` registry (`snapshot-caller-policy.ts`) — never a user JWT, never a browser /
 * BFF route. Authorization runs BEFORE the query is parsed and before the snapshot is read, so a denied caller learns
 * nothing about the source state. Registered only where the durable PostgreSQL snapshot capability exists.
 */

import {
  ServiceError,
  createBadRequestError,
  isInsightSnapshotLimit,
  isInsightSnapshotRequest,
  type InsightSnapshotRequest,
  type InsightSnapshotResponse,
} from "@kpss/contracts";
import type { HttpServer, RequestContext, ServiceAuthPolicy } from "@kpss/service-core";
import type { IInsightSnapshotSource } from "../domain/types.js";
import { InsightSnapshotInvalidCursorError, InsightSnapshotStaleError } from "../domain/insight-snapshot.js";
import { requireInsightSnapshotCaller } from "./snapshot-caller-policy.js";

export const INSIGHT_SNAPSHOT_PATH = "/v1/internal/insights/snapshot";

/** The opaque cursor bound of the neutral snapshot contract (`cursor.maxLength`). */
const SNAPSHOT_CURSOR_MAX_LENGTH = 512;

/** Parse + strictly validate the snapshot query string into the neutral request. */
function parseInsightSnapshotQuery(query: Record<string, string> | undefined): InsightSnapshotRequest {
  const q = query ?? {};
  const request: InsightSnapshotRequest = { userId: String(q.userId ?? "") };
  if (q.cursor !== undefined) {
    if (q.cursor.length < 1 || q.cursor.length > SNAPSHOT_CURSOR_MAX_LENGTH) {
      throw createBadRequestError("cursor geçersiz.");
    }
    request.cursor = q.cursor;
  }
  if (q.limit !== undefined) {
    const n = /^\d+$/.test(q.limit) ? Number(q.limit) : Number.NaN;
    if (!isInsightSnapshotLimit(n)) throw createBadRequestError("limit 1-100 arasında bir tam sayı olmalıdır.");
    request.limit = n;
  }
  if (!isInsightSnapshotRequest(request)) {
    throw createBadRequestError("userId (UUID) zorunludur.");
  }
  return request;
}

/**
 * Transport mapping of the neutral snapshot outcomes (the contract fixes NO status): SNAPSHOT_STALE -> 409 CONFLICT,
 * INVALID_CURSOR -> 400 BAD_REQUEST; the stable code travels as the error detail code (the exact shape the read-api
 * snapshot clients recognise).
 */
function mapInsightSnapshotError(err: unknown): unknown {
  if (err instanceof InsightSnapshotStaleError) {
    return new ServiceError({
      code: "CONFLICT",
      statusCode: 409,
      message: err.message,
      details: [{ code: err.code, message: err.message }],
    });
  }
  if (err instanceof InsightSnapshotInvalidCursorError) {
    return createBadRequestError(err.message, [{ field: "cursor", code: err.code, message: err.message }]);
  }
  return err;
}

export function registerInsightSnapshotRoute(
  server: HttpServer,
  source: IInsightSnapshotSource,
  serviceAuthPolicy: ServiceAuthPolicy,
): void {
  server.get(INSIGHT_SNAPSHOT_PATH, async (ctx: RequestContext): Promise<InsightSnapshotResponse> => {
    requireInsightSnapshotCaller(ctx, serviceAuthPolicy);
    const request = parseInsightSnapshotQuery(ctx.query);
    try {
      return await source.getInsightSnapshot(request);
    } catch (err) {
      throw mapInsightSnapshotError(err);
    }
  });
}
