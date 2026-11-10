/**
 * @fileoverview W4-L — the Planner-owned SOURCE SNAPSHOT route
 * (`planner.getDaySnapshot` v1, docs/architecture/W4L_PLANNER_SOURCE.md §2.2;
 * PLATFORM_ARCHITECTURE §R10): `GET /v1/internal/planner/days/snapshot?userId=&cursor=&limit=`.
 *
 * INTERNAL, service-to-service ONLY: the allowlisted `read-api` workload
 * authenticated through the existing `PLANNER_SERVICE_AUTH_CALLERS_JSON` registry
 * (`snapshot-caller-policy.ts`) — never the mixed user-JWT-or-service actor, never a
 * browser / BFF route. Authorization runs BEFORE the query is parsed and before the
 * snapshot is read, so a denied caller learns nothing about the source state.
 * Registered only where the durable PostgreSQL snapshot capability exists.
 */

import {
  ServiceError,
  createBadRequestError,
  isPlannerDaySnapshotLimit,
  isPlannerDaySnapshotRequest,
  type PlannerDaySnapshotRequest,
  type PlannerDaySnapshotResponse,
} from "@kpss/contracts";
import type { HttpServer, RequestContext, ServiceAuthPolicy } from "@kpss/service-core";
import type { IPlannerDaySnapshotSource } from "../domain/types.js";
import {
  PlannerDaySnapshotInvalidCursorError,
  PlannerDaySnapshotStaleError,
} from "../domain/planner-day-snapshot.js";
import { requirePlannerSnapshotCaller } from "./snapshot-caller-policy.js";

export const PLANNER_DAY_SNAPSHOT_PATH = "/v1/internal/planner/days/snapshot";

/** The opaque cursor bound of the neutral snapshot contract (`cursor.maxLength`). */
const SNAPSHOT_CURSOR_MAX_LENGTH = 512;

/** Parse + strictly validate the snapshot query string into the neutral request. */
function parsePlannerDaySnapshotQuery(query: Record<string, string> | undefined): PlannerDaySnapshotRequest {
  const q = query ?? {};
  const request: PlannerDaySnapshotRequest = { userId: String(q.userId ?? "") };
  if (q.cursor !== undefined) {
    if (q.cursor.length < 1 || q.cursor.length > SNAPSHOT_CURSOR_MAX_LENGTH) {
      throw createBadRequestError("cursor geçersiz.");
    }
    request.cursor = q.cursor;
  }
  if (q.limit !== undefined) {
    const n = /^\d+$/.test(q.limit) ? Number(q.limit) : Number.NaN;
    if (!isPlannerDaySnapshotLimit(n)) throw createBadRequestError("limit 1-100 arasında bir tam sayı olmalıdır.");
    request.limit = n;
  }
  if (!isPlannerDaySnapshotRequest(request)) {
    throw createBadRequestError("userId (UUID) zorunludur.");
  }
  return request;
}

/**
 * Transport mapping of the neutral snapshot outcomes (the contract fixes NO status):
 * SNAPSHOT_STALE -> 409 CONFLICT, INVALID_CURSOR -> 400 BAD_REQUEST; the stable code
 * travels as the error detail code.
 */
function mapPlannerDaySnapshotError(err: unknown): unknown {
  if (err instanceof PlannerDaySnapshotStaleError) {
    return new ServiceError({
      code: "CONFLICT",
      statusCode: 409,
      message: err.message,
      details: [{ code: err.code, message: err.message }],
    });
  }
  if (err instanceof PlannerDaySnapshotInvalidCursorError) {
    return createBadRequestError(err.message, [{ field: "cursor", code: err.code, message: err.message }]);
  }
  return err;
}

export function registerPlannerDaySnapshotRoute(
  server: HttpServer,
  source: IPlannerDaySnapshotSource,
  serviceAuthPolicy: ServiceAuthPolicy,
): void {
  server.get(PLANNER_DAY_SNAPSHOT_PATH, async (ctx: RequestContext): Promise<PlannerDaySnapshotResponse> => {
    requirePlannerSnapshotCaller(ctx, serviceAuthPolicy);
    const request = parsePlannerDaySnapshotQuery(ctx.query);
    try {
      return await source.getDaySnapshot(request);
    } catch (err) {
      throw mapPlannerDaySnapshotError(err);
    }
  });
}
