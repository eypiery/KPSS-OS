/**
 * @fileoverview Internal server-to-server Game Question Provider endpoint.
 * Protected by service-to-service authentication.
 * Returns authoritative question material with correct answers for Game Engine.
 *
 * W6-D (WAVE6_EXECUTION_BRIEF §2 T7, §4 W6-D): the payload stays byte-identical to HEAD, but its inputs come from the
 * SERVED generation only:
 *   - the pool = the server-only `secure_game_pool` artifact (487 items in exact `getQuestionPool()` order), run through
 *     `materializeRun` / `filterByScope` from the data-free subpath `@kpss/study-content/pool` (no corpus import);
 *   - the scope label = a lookup over the public `catalog` artifact with `describeScope`'s exact fallbacks ("Karışık" for
 *     `karisik` or an unknown subject; the subject label for `ders` or an unknown topic; else the topic title);
 *   - `contentVersion` = the catalog artifact's legacy `revision`.
 * No servable generation (or no pool / catalog in it) → 503 `no-store`, never an empty run.
 */

import { randomUUID } from "node:crypto";
import {
  createBadRequestError,
  type GameQuestionSetRequest,
  type GameQuestionSetResponse,
} from "@kpss/contracts";
import {
  HttpServer,
  RequestContext,
  createServiceAuthPolicy,
  requireServiceAuth,
} from "@kpss/service-core";
import { filterByScope, materializeRun } from "@kpss/study-content/pool";
import type { ContentApiConfig } from "../config.js";
import { noStoreUnavailableResponse } from "../delivery/http/cache-policy.js";
import {
  SECURE_GAME_POOL_LOGICAL_KEY,
  type DeliveryCatalogArtifact,
  type DeliverySecureGamePoolArtifact,
} from "../delivery/model.js";
import { servedCatalog, type LegacyRouteDeps } from "./content.js";

/** `GameScope` of the pool module (taken from its signature: the subpath exports no types module). */
type GameScope = Parameters<typeof filterByScope>[1];

/** The HEAD `describeScope` (`packages/study-content/src/catalog.ts`) over the served catalog artifact, same fallbacks. */
export function scopeLabelFromCatalog(catalog: DeliveryCatalogArtifact, scope: GameScope): string {
  if (scope.mode === "karisik") return "Karışık";

  const subject = catalog.subjects.find((entry) => entry.slug === scope.subjectSlug);
  if (!subject) return "Karışık";
  if (scope.mode === "ders") return subject.label;

  const topic = subject.topics.find((entry) => entry.slug === scope.topicSlug);
  return topic ? topic.title : subject.label;
}

export function registerInternalGameRoutes(server: HttpServer, config: ContentApiConfig, deps: LegacyRouteDeps): void {
  const serviceAuthPolicy = createServiceAuthPolicy({
    registryJson: config.serviceAuthCallersJson,
    legacySecret: config.serviceSecret,
    configName: "CONTENT_SERVICE_AUTH_CALLERS_JSON",
  });

  server.post(
    "/v1/internal/game/question-sets",
    async (ctx: RequestContext): Promise<GameQuestionSetResponse | Response> => {
      // 1. Service-to-service authentication validation
      requireServiceAuth(ctx, serviceAuthPolicy);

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

      // 3. The served generation: its catalog (scope label, revision) and its server-only pool
      const served = servedCatalog(deps.generations);
      const poolEntry = served?.view.resolve("secure_game_pool", SECURE_GAME_POOL_LOGICAL_KEY) ?? null;
      if (!served || !poolEntry || poolEntry.artifact.visibility !== "secure") return noStoreUnavailableResponse();
      const pool = (poolEntry.artifact.body as DeliverySecureGamePoolArtifact).items;

      // 4. Materialize run from canonical question pool
      const scopeLabel = scopeLabelFromCatalog(served.catalog, scope);
      const blueprint = materializeRun(pool, scope, scopeLabel, runId, count);

      if (blueprint.items.length === 0) {
        throw createBadRequestError(`Bu kapsamda yeterli soru bulunamadı: ${scopeLabel}`);
      }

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
        contentVersion: served.catalog.contentVersion.revision,
      };
    },
  );
}
