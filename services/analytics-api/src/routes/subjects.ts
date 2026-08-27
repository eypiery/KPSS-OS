/**
 * @fileoverview Subject health cards REST route (/v1/subjects).
 */

import type { SubjectHealthCardDto } from "@kpss/contracts";
import { HttpServer, RequestContext, requireAuthenticatedUser } from "@kpss/service-core";
import type { IAnalyticsReader } from "../domain/types.js";

export function registerSubjectRoutes(server: HttpServer, reader: IAnalyticsReader): void {
  server.get("/v1/subjects", async (ctx: RequestContext): Promise<SubjectHealthCardDto[]> => {
    const { userId } = requireAuthenticatedUser(ctx);
    const authHeader = ctx.req.headers.authorization;
    return reader.getSubjectHealthCards(userId, authHeader);
  });
}
