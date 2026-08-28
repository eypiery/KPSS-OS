/**
 * @fileoverview Internal service-authenticated Exams reads (/v1/internal/exams).
 *
 * EXAMS-RESIDUAL-SERVICE-SEAM-A — consumed by the nightly cron (R2/R3 trend
 * inputs) and the AI Coach context builder. Authenticate with `x-service-auth`
 * / EXAMS_SERVICE_SECRET (constant-time, fail-closed). A normal user JWT alone
 * can never reach these — identity is the explicit `userId` query parameter,
 * trusted only after service auth.
 */

import {
  createBadRequestError,
  type ExamsAiContextDto,
  type ExamsTrendInputsResponse,
} from "@kpss/contracts";
import { HttpServer, type RequestContext, requireServiceAuth } from "@kpss/service-core";
import type { IExamsRepository } from "../domain/types.js";

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function registerInternalExamsRoutes(
  server: HttpServer,
  repository: IExamsRepository,
  serviceSecret: string | undefined,
): void {
  // GET /v1/internal/exams/trend-inputs?userId=... — nightly cron R2/R3.
  server.get(
    "/v1/internal/exams/trend-inputs",
    async (ctx: RequestContext): Promise<ExamsTrendInputsResponse> => {
      requireServiceAuth(ctx, serviceSecret);
      const userId = ctx.query?.userId;
      if (!userId || !UUID_RE.test(userId)) {
        throw createBadRequestError("userId (UUID) query parametresi zorunludur.");
      }
      return repository.getCronTrendInputs(userId);
    },
  );

  // GET /v1/internal/exams/ai-context?userId=...&limit=N — AI Coach context.
  server.get(
    "/v1/internal/exams/ai-context",
    async (ctx: RequestContext): Promise<ExamsAiContextDto> => {
      requireServiceAuth(ctx, serviceSecret);
      const userId = ctx.query?.userId;
      if (!userId || !UUID_RE.test(userId)) {
        throw createBadRequestError("userId (UUID) query parametresi zorunludur.");
      }
      const limitRaw = ctx.query?.limit ? Number.parseInt(ctx.query.limit, 10) : 5;
      const limit = Number.isFinite(limitRaw) ? limitRaw : 5;
      return repository.getAiContext(userId, limit);
    },
  );
}
