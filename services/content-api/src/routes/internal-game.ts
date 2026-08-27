/**
 * @fileoverview Internal server-to-server Game Question Provider endpoint.
 * Protected by service-to-service authentication.
 * Returns authoritative question material with correct answers for Game Engine.
 */

import { randomUUID, timingSafeEqual, createHash } from "node:crypto";
import {
  createBadRequestError,
  createForbiddenError,
  type GameQuestionSetRequest,
  type GameQuestionSetResponse,
} from "@kpss/contracts";
import { HttpServer, RequestContext } from "@kpss/service-core";
import {
  describeScope,
  getContentVersion,
  getQuestionPool,
  materializeRun,
  type GameScope,
} from "@kpss/study-content";
import type { ContentApiConfig } from "../config.js";

function safeCompareSecrets(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const hashA = createHash("sha256").update(provided).digest();
  const hashB = createHash("sha256").update(expected).digest();
  return timingSafeEqual(hashA, hashB);
}

export function registerInternalGameRoutes(server: HttpServer, config: ContentApiConfig): void {
  server.post(
    "/v1/internal/game/question-sets",
    async (ctx: RequestContext): Promise<GameQuestionSetResponse> => {
      // 1. Service-to-service authentication validation
      if (config.serviceSecret) {
        const serviceAuthHeader = ctx.req.headers["x-service-auth"];
        const authHeader = ctx.req.headers["authorization"];
        let providedSecret: string | undefined;

        if (typeof serviceAuthHeader === "string") {
          providedSecret = serviceAuthHeader;
        } else if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
          providedSecret = authHeader.slice(7).trim();
        }

        if (!providedSecret || !safeCompareSecrets(providedSecret, config.serviceSecret)) {
          throw createForbiddenError("Forbidden: Invalid service authentication credential");
        }
      }

      // 2. Validate input payload
      const body = ctx.body as Partial<GameQuestionSetRequest> | undefined;
      if (!body || typeof body !== "object") {
        throw createBadRequestError("Geçersiz istek gövdesi.");
      }

      const mode = body.mode;
      if (mode !== "karisik" && mode !== "ders" && mode !== "konu") {
        throw createBadRequestError("Geçersiz oyun modu ('karisik', 'ders', 'konu').");
      }

      let scope: GameScope;
      if (mode === "karisik") {
        scope = { mode: "karisik" };
      } else if (mode === "ders") {
        if (!body.subjectSlug || typeof body.subjectSlug !== "string") {
          throw createBadRequestError("Ders modu için 'subjectSlug' gereklidir.");
        }
        scope = { mode: "ders", subjectSlug: body.subjectSlug };
      } else {
        if (!body.subjectSlug || !body.topicSlug) {
          throw createBadRequestError("Konu modu için 'subjectSlug' ve 'topicSlug' gereklidir.");
        }
        scope = { mode: "konu", subjectSlug: body.subjectSlug, topicSlug: body.topicSlug };
      }

      const count = typeof body.count === "number" && body.count > 0 && body.count <= 50 ? body.count : 10;
      const runId = typeof body.runId === "string" && body.runId.trim().length > 0 ? body.runId.trim() : randomUUID();

      // 3. Materialize run from canonical question pool
      const pool = getQuestionPool();
      const scopeLabel = describeScope(scope);
      const blueprint = materializeRun(pool, scope, scopeLabel, runId, count);

      if (blueprint.items.length === 0) {
        throw createBadRequestError(`Bu kapsamda yeterli soru bulunamadı: ${scopeLabel}`);
      }

      const cv = getContentVersion();

      return {
        runId: blueprint.runId,
        scope: blueprint.scope,
        scopeLabel: blueprint.scopeLabel,
        items: blueprint.items.map((item) => ({
          id: item.id,
          subjectSlug: item.subjectSlug,
          subjectLabel: item.subjectLabel,
          topicSlug: item.topicSlug,
          topicTitle: item.topicTitle,
          sectionTitle: item.sectionTitle,
          prompt: item.prompt,
          options: item.options,
          correctIndex: item.correctIndex,
          shape: item.shape,
          explanation: item.explanation,
          timeLimitMs: item.timeLimitMs,
          href: item.href,
        })),
        contentVersion: cv.revision,
      };
    },
  );
}
