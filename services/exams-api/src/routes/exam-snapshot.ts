/**
 * @fileoverview W4-M — the Exams-owned SOURCE SNAPSHOT route (`assessment.getExamSnapshot` v1,
 * docs/architecture/W4M_ASSESSMENT_SOURCE.md §2.2; PLATFORM_ARCHITECTURE §R10):
 * `GET /v1/internal/exams/snapshot?userId=&cursor=&limit=`. Mirrors the Planner `routes/day-snapshot.ts` (W4-L).
 *
 * INTERNAL, service-to-service ONLY: the allowlisted `read-api` workload authenticated through the existing
 * `EXAMS_SERVICE_AUTH_CALLERS_JSON` registry (`snapshot-caller-policy.ts`) — never a user JWT, never a browser / BFF
 * route. Authorization runs BEFORE the query is parsed and before the snapshot is read, so a denied caller learns
 * nothing about the source state. Registered only where the durable PostgreSQL snapshot capability exists.
 */

import {
  ServiceError,
  createBadRequestError,
  isAssessmentExamSnapshotLimit,
  isAssessmentExamSnapshotRequest,
  type AssessmentExamSnapshotRequest,
  type AssessmentExamSnapshotResponse,
} from "@kpss/contracts";
import type { HttpServer, RequestContext, ServiceAuthPolicy } from "@kpss/service-core";
import type { IExamSnapshotSource } from "../domain/types.js";
import { ExamSnapshotInvalidCursorError, ExamSnapshotStaleError } from "../domain/exam-snapshot.js";
import { requireExamsSnapshotCaller } from "./snapshot-caller-policy.js";

export const EXAM_SNAPSHOT_PATH = "/v1/internal/exams/snapshot";

/** The opaque cursor bound of the neutral snapshot contract (`cursor.maxLength`). */
const SNAPSHOT_CURSOR_MAX_LENGTH = 512;

/** Parse + strictly validate the snapshot query string into the neutral request. */
function parseExamSnapshotQuery(query: Record<string, string> | undefined): AssessmentExamSnapshotRequest {
  const q = query ?? {};
  const request: AssessmentExamSnapshotRequest = { userId: String(q.userId ?? "") };
  if (q.cursor !== undefined) {
    if (q.cursor.length < 1 || q.cursor.length > SNAPSHOT_CURSOR_MAX_LENGTH) {
      throw createBadRequestError("cursor geçersiz.");
    }
    request.cursor = q.cursor;
  }
  if (q.limit !== undefined) {
    const n = /^\d+$/.test(q.limit) ? Number(q.limit) : Number.NaN;
    if (!isAssessmentExamSnapshotLimit(n)) throw createBadRequestError("limit 1-100 arasında bir tam sayı olmalıdır.");
    request.limit = n;
  }
  if (!isAssessmentExamSnapshotRequest(request)) {
    throw createBadRequestError("userId (UUID) zorunludur.");
  }
  return request;
}

/**
 * Transport mapping of the neutral snapshot outcomes (the contract fixes NO status): SNAPSHOT_STALE -> 409 CONFLICT,
 * INVALID_CURSOR -> 400 BAD_REQUEST; the stable code travels as the error detail code (the exact shape the read-api
 * snapshot clients recognise).
 */
function mapExamSnapshotError(err: unknown): unknown {
  if (err instanceof ExamSnapshotStaleError) {
    return new ServiceError({
      code: "CONFLICT",
      statusCode: 409,
      message: err.message,
      details: [{ code: err.code, message: err.message }],
    });
  }
  if (err instanceof ExamSnapshotInvalidCursorError) {
    return createBadRequestError(err.message, [{ field: "cursor", code: err.code, message: err.message }]);
  }
  return err;
}

export function registerExamSnapshotRoute(
  server: HttpServer,
  source: IExamSnapshotSource,
  serviceAuthPolicy: ServiceAuthPolicy,
): void {
  server.get(EXAM_SNAPSHOT_PATH, async (ctx: RequestContext): Promise<AssessmentExamSnapshotResponse> => {
    requireExamsSnapshotCaller(ctx, serviceAuthPolicy);
    const request = parseExamSnapshotQuery(ctx.query);
    try {
      return await source.getExamSnapshot(request);
    } catch (err) {
      throw mapExamSnapshotError(err);
    }
  });
}
