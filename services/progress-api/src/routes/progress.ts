/**
 * @fileoverview Topic Progress and Mastery REST routes (/v1/progress).
 */

import {
  createBadRequestError,
  createNotFoundError,
  type SetTopicCompletedResponse,
  type TopicProgressDto,
  type UserProgressOverviewDto,
} from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { IProgressRepository } from "../domain/types.js";

export function registerProgressRoutes(server: HttpServer, repo: IProgressRepository): void {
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
    async (ctx: RequestContext): Promise<SetTopicCompletedResponse> => {
      const { userId } = requireAuthenticatedUser(ctx);
      const topicId = ctx.params?.topicId;

      if (!topicId || typeof topicId !== "string" || topicId.trim().length === 0) {
        throw createBadRequestError("Geçersiz konu kimliği.");
      }

      const result = await repo.setTopicCompleted(userId, topicId.trim());
      return {
        topicId: topicId.trim(),
        isCompleted: result.isCompleted,
        srItemCreated: result.srItemCreated,
      };
    },
  );
}
