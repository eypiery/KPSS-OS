/**
 * @fileoverview Topic mastery list & detail REST routes (/v1/topics).
 */

import type { TopicDetailDto, TopicMasteryAnalysisDto } from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { IAnalyticsReader } from "../domain/types.js";

export function registerTopicRoutes(server: HttpServer, reader: IAnalyticsReader): void {
  server.get("/v1/topics", async (ctx: RequestContext): Promise<TopicMasteryAnalysisDto[]> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const authHeader = ctx.req.headers.authorization;
    const items = await reader.getTopicMasteryList(userId, authHeader);

    const subjectFilter = ctx.query?.subjectId;
    if (subjectFilter) {
      return items.filter((t) => t.subjectId.toLowerCase() === subjectFilter.toLowerCase());
    }

    return items;
  });

  server.get("/v1/topics/:id/detail", async (ctx: RequestContext): Promise<TopicDetailDto | null> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const id = ctx.params?.id;
    if (!id) return null;
    const authHeader = ctx.req.headers.authorization;
    return reader.getTopicDetail(userId, id, authHeader);
  });
}
