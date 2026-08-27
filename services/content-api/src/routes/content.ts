/**
 * @fileoverview Public browser-safe educational content routes.
 * Security Invariant: Public endpoints MUST NOT leak hidden answer keys or scoring metadata.
 */

import {
  createNotFoundError,
  createBadRequestError,
  type ContentSubjectDto,
  type ContentTopicSummaryDto,
  type ContentTopicDetailDto,
  type ContentVersionDto,
  type ContentCatalogSummaryDto,
} from "@kpss/contracts";
import { HttpServer, RequestContext } from "@kpss/service-core";
import {
  getCatalog,
  getPlayableLesson,
  getContentVersion,
} from "@kpss/study-content";

export function registerContentRoutes(server: HttpServer): void {
  // GET /v1/content/version
  server.get("/v1/content/version", async (): Promise<ContentVersionDto> => {
    return getContentVersion();
  });

  // GET /v1/content/catalog
  server.get("/v1/content/catalog", async (): Promise<ContentCatalogSummaryDto> => {
    const catalog = getCatalog();
    return {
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
  });

  // GET /v1/subjects
  server.get("/v1/subjects", async (): Promise<ContentSubjectDto[]> => {
    const catalog = getCatalog();
    return catalog.subjects.map((s) => ({
      slug: s.slug,
      label: s.label,
      itemCount: s.itemCount,
      topicsCount: s.topics.length,
    }));
  });

  // GET /v1/subjects/:slug/topics
  server.get("/v1/subjects/:slug/topics", async (ctx: RequestContext): Promise<ContentTopicSummaryDto[]> => {
    const subjectSlug = ctx.params?.slug;
    if (!subjectSlug) throw createBadRequestError("Ders slug'ı gereklidir.");

    const catalog = getCatalog();
    const subject = catalog.subjects.find((s) => s.slug === subjectSlug);
    if (!subject) throw createNotFoundError(`Ders bulunamadı: ${subjectSlug}`);

    return subject.topics.map((t) => ({
      slug: t.slug,
      title: t.title,
      itemCount: t.itemCount,
      subjectSlug: subject.slug,
    }));
  });

  // GET /v1/topics/:slug
  server.get("/v1/topics/:slug", async (ctx: RequestContext): Promise<ContentTopicDetailDto> => {
    const topicSlug = ctx.params?.slug;
    if (!topicSlug) throw createBadRequestError("Konu slug'ı gereklidir.");

    const lesson = getPlayableLesson(topicSlug);
    if (!lesson) throw createNotFoundError(`Konu bulunamadı: ${topicSlug}`);

    const catalog = getCatalog();
    const subject = catalog.subjects.find((s) => s.slug === lesson.subjectSlug);
    const topicEntry = subject?.topics.find((t) => t.slug === topicSlug);

    return {
      slug: lesson.topicSlug,
      title: lesson.topicTitle,
      subjectSlug: lesson.subjectSlug,
      subjectLabel: lesson.subjectLabel,
      itemCount: topicEntry?.itemCount ?? 0,
      sections: lesson.sections.map((s) => ({
        step: s.step,
        title: s.title,
        rule: s.rule,
      })),
    };
  });
}
