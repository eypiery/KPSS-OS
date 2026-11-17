/**
 * @fileoverview Public browser-safe educational content routes (W6-D: served from the generation store).
 * Security Invariant: Public endpoints MUST NOT leak hidden answer keys or scoring metadata.
 *
 * Every body is derived from the SERVED generation only (WAVE6_EXECUTION_BRIEF §4 W6-D, T1, T6):
 *   - `/v1/content/version`, `/v1/content/catalog`, `/v1/subjects`, `/v1/subjects/:slug/topics` ← the public `catalog`
 *     artifact;
 *   - `/v1/topics/:slug` ← the public `topic` artifact of that slug (its sections pass the `{step, title, rule}` allow-list
 *     again here, defence in depth).
 * No `@kpss/study-content` import: the answer-bearing corpus never enters the HTTP server's module graph.
 *
 * Headers (T6, F's one cache policy): a 200 is `public, max-age=60` + `x-content-generation`; an unknown slug is a
 * handler-produced 404 `no-store` whose body is the HEAD `createNotFoundError` JSON; no servable generation → 503
 * `no-store` on every route (never an empty catalog).
 */

import {
  createBadRequestError,
  createNotFoundError,
  type ContentCatalogSummaryDto,
  type ContentSubjectDto,
  type ContentTopicDetailDto,
  type ContentTopicSummaryDto,
  type ContentVersionDto,
} from "@kpss/contracts";
import type { HttpServer, RequestContext } from "@kpss/service-core";
import type { GenerationStoreSource, GenerationStoreView } from "../delivery/generation-store.js";
import { legacyJsonResponse, noStoreErrorResponse, noStoreUnavailableResponse } from "../delivery/http/cache-policy.js";
import {
  CATALOG_LOGICAL_KEY,
  type DeliveryCatalogArtifact,
  type DeliveryTopicArtifact,
} from "../delivery/model.js";

/** What the legacy routes serve from: A's source port (null view → 503). */
export interface LegacyRouteDeps {
  generations: GenerationStoreSource;
}

/** The served generation and its public catalog artifact, or null when nothing is servable. */
export interface ServedCatalog {
  view: GenerationStoreView;
  catalog: DeliveryCatalogArtifact;
}

/**
 * The served generation's public `catalog` artifact. Null when there is no current view, or the view has no READY public
 * catalog (a generation without its catalog is not servable — never an empty catalog).
 */
export function servedCatalog(generations: GenerationStoreSource): ServedCatalog | null {
  const view = generations.current();
  if (!view) return null;
  const resolved = view.resolve("catalog", CATALOG_LOGICAL_KEY);
  if (!resolved || resolved.artifact.visibility !== "public") return null;
  return { view, catalog: resolved.artifact.body as DeliveryCatalogArtifact };
}

/** `/v1/content/version` (and `/v1/meta`'s `contentVersion`): the legacy version plus the additive `generationId`. */
export function contentVersionOf(served: ServedCatalog): ContentVersionDto {
  const cv = served.catalog.contentVersion;
  return {
    version: cv.version,
    revision: cv.revision,
    totalQuestions: cv.totalQuestions,
    totalTopics: cv.totalTopics,
    generationId: served.view.generationId,
  };
}

export function registerContentRoutes(server: HttpServer, deps: LegacyRouteDeps): void {
  const { generations } = deps;

  // GET /v1/content/version
  server.get("/v1/content/version", (): Response => {
    const served = servedCatalog(generations);
    if (!served) return noStoreUnavailableResponse();
    return legacyJsonResponse(contentVersionOf(served), served.view.generationId);
  });

  // GET /v1/content/catalog
  server.get("/v1/content/catalog", (): Response => {
    const served = servedCatalog(generations);
    if (!served) return noStoreUnavailableResponse();
    const { catalog } = served;
    const body: ContentCatalogSummaryDto = {
      totalItems: catalog.totalItems,
      totalTopics: catalog.totalTopics,
      subjects: catalog.subjects.map((s) => ({
        slug: s.slug,
        label: s.label,
        itemCount: s.itemCount,
        topics: s.topics.map((t) => ({
          slug: t.slug,
          title: t.title,
          itemCount: t.itemCount,
        })),
      })),
    };
    return legacyJsonResponse(body, served.view.generationId);
  });

  // GET /v1/subjects
  server.get("/v1/subjects", (): Response => {
    const served = servedCatalog(generations);
    if (!served) return noStoreUnavailableResponse();
    const body: ContentSubjectDto[] = served.catalog.subjects.map((s) => ({
      slug: s.slug,
      label: s.label,
      itemCount: s.itemCount,
      topicsCount: s.topics.length,
    }));
    return legacyJsonResponse(body, served.view.generationId);
  });

  // GET /v1/subjects/:slug/topics
  server.get("/v1/subjects/:slug/topics", (ctx: RequestContext): Response => {
    const subjectSlug = ctx.params?.slug;
    if (!subjectSlug) throw createBadRequestError("Ders slug'ı gereklidir.");

    const served = servedCatalog(generations);
    if (!served) return noStoreUnavailableResponse();
    const subject = served.catalog.subjects.find((s) => s.slug === subjectSlug);
    if (!subject) return noStoreErrorResponse(createNotFoundError(`Ders bulunamadı: ${subjectSlug}`));

    const body: ContentTopicSummaryDto[] = subject.topics.map((t) => ({
      slug: t.slug,
      title: t.title,
      itemCount: t.itemCount,
      subjectSlug: subject.slug,
    }));
    return legacyJsonResponse(body, served.view.generationId);
  });

  // GET /v1/topics/:slug
  server.get("/v1/topics/:slug", (ctx: RequestContext): Response => {
    const topicSlug = ctx.params?.slug;
    if (!topicSlug) throw createBadRequestError("Konu slug'ı gereklidir.");

    const view = generations.current();
    if (!view) return noStoreUnavailableResponse();
    const resolved = view.resolve("topic", topicSlug);
    if (!resolved || resolved.artifact.visibility !== "public") {
      return noStoreErrorResponse(createNotFoundError(`Konu bulunamadı: ${topicSlug}`));
    }
    const topic = resolved.artifact.body as DeliveryTopicArtifact;

    const body: ContentTopicDetailDto = {
      slug: topic.slug,
      title: topic.title,
      subjectSlug: topic.subjectSlug,
      subjectLabel: topic.subjectLabel,
      itemCount: topic.itemCount,
      sections: topic.sections.map((s) => ({
        step: s.step,
        title: s.title,
        rule: s.rule,
      })),
    };
    return legacyJsonResponse(body, view.generationId);
  });
}
