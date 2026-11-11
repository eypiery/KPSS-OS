/**
 * @fileoverview Topic Progress and Mastery REST routes (/v1/progress).
 */

import {
  createBadRequestError,
  createCausalWriteRecorder,
  createNotFoundError,
  withCausalWrite,
  type WithCausalWrite,
  type ProgressBackupDto,
  type ProgressImportRequest,
  type ProgressImportResponse,
  type SetTopicCompletedResponse,
  type TopicProgressDto,
  type UserProgressOverviewDto,
} from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { IProgressBackupRepository, IProgressRepository } from "../domain/types.js";
import { mutationOptionsFromRequest } from "./study-session-event-context.js";

export function registerProgressRoutes(
  server: HttpServer,
  repo: IProgressRepository,
  backupRepo?: IProgressBackupRepository,
): void {
  // GET /v1/progress/overview
  server.get("/v1/progress/overview", async (ctx: RequestContext): Promise<UserProgressOverviewDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    return repo.getUserOverview(userId);
  });

  // GET /v1/progress/topics
  server.get("/v1/progress/topics", async (ctx: RequestContext): Promise<TopicProgressDto[]> => {
    const { userId } = requireAuthenticatedUser(ctx);
    return repo.listUserTopicProgress(userId);
  });

  // GET /v1/progress/topics/:topicId
  server.get("/v1/progress/topics/:topicId", async (ctx: RequestContext): Promise<TopicProgressDto> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const topicId = ctx.params?.topicId;

    if (!topicId || typeof topicId !== "string" || topicId.trim().length === 0) {
      throw createBadRequestError("Geçersiz konu kimliği.");
    }

    const progress = await repo.getTopicProgress(userId, topicId.trim());
    if (!progress) {
      throw createNotFoundError(`Konu ilerlemesi bulunamadı: ${topicId}`);
    }

    return progress;
  });

  // POST /v1/progress/topics/:topicId/complete
  server.post(
    "/v1/progress/topics/:topicId/complete",
    async (ctx: RequestContext): Promise<WithCausalWrite<SetTopicCompletedResponse>> => {
      const { userId } = requireAuthenticatedUser(ctx);
      const topicId = ctx.params?.topicId;

      if (!topicId || typeof topicId !== "string" || topicId.trim().length === 0) {
        throw createBadRequestError("Geçersiz konu kimliği.");
      }

      // W4-N — the request lineage is stamped on the created SR item's `review.item.changed` event.
      // W4-R — additively reports `causal` (`progress.review_items`) when the completion created the topic's SR item;
      // an already active item emits nothing and reports nothing.
      const causal = createCausalWriteRecorder();
      const result = await repo.setTopicCompleted(userId, topicId.trim(), mutationOptionsFromRequest(ctx, causal));
      return withCausalWrite(
        {
          topicId: topicId.trim(),
          isCompleted: result.isCompleted,
          srItemCreated: result.srItemCreated,
        },
        causal,
      );
    },
  );

  // GET /v1/progress/export
  if (backupRepo) {
    server.get("/v1/progress/export", async (ctx: RequestContext): Promise<ProgressBackupDto> => {
      const { userId } = requireAuthenticatedUser(ctx);
      return backupRepo.exportBackup(userId);
    });

    // PUT /v1/progress/import
    server.put("/v1/progress/import", async (ctx: RequestContext): Promise<ProgressImportResponse> => {
      const { userId } = requireAuthenticatedUser(ctx);
      const body = ctx.body as ProgressImportRequest;
      if (!body || typeof body !== "object") {
        throw createBadRequestError("Geçersiz yedek verisi.");
      }
      return backupRepo.importBackup(userId, body, mutationOptionsFromRequest(ctx));
    });
  }
}

