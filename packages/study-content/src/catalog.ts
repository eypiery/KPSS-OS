/**
 * @fileoverview Canonical Study Content Catalog.
 * Authoritative provider for subjects, topics, and playable lessons.
 */

import { CANONICAL_PLAYABLE_LESSONS } from "./data/lessons-data.js";
import { buildPool, filterByScope } from "./pool.js";
import type {
  CatalogSubject,
  ContentCatalog,
  GameScope,
  ItemCandidate,
  PlayableLesson,
} from "./types.js";

export const SUBJECT_LABELS: Record<string, string> = {
  turkce: "Türkçe",
  matematik: "Matematik",
  tarih: "Tarih",
  cografya: "Coğrafya",
  vatandaslik: "Vatandaşlık",
};

const SUBJECT_ORDER = Object.keys(SUBJECT_LABELS);

export function getSubjectLabel(slug: string): string {
  return SUBJECT_LABELS[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1);
}

export function subjectSortIndex(slug: string): number {
  const idx = SUBJECT_ORDER.indexOf(slug);
  return idx === -1 ? SUBJECT_ORDER.length : idx;
}

let cachedLessons: PlayableLesson[] | null = null;
let cachedPool: ItemCandidate[] | null = null;
let cachedCatalog: ContentCatalog | null = null;

export function getPlayableLessons(): PlayableLesson[] {
  if (!cachedLessons) {
    cachedLessons = [...CANONICAL_PLAYABLE_LESSONS].sort(
      (a, b) =>
        subjectSortIndex(a.subjectSlug) - subjectSortIndex(b.subjectSlug) ||
        a.topicSlug.localeCompare(b.topicSlug),
    );
  }
  return cachedLessons;
}

export function getQuestionPool(): ItemCandidate[] {
  cachedPool ??= buildPool(getPlayableLessons());
  return cachedPool;
}

export function getPlayableLesson(topicSlug: string): PlayableLesson | null {
  return getPlayableLessons().find((l) => l.topicSlug === topicSlug) ?? null;
}

export function getCatalog(): ContentCatalog {
  if (cachedCatalog) return cachedCatalog;

  const pool = getQuestionPool();
  const lessons = getPlayableLessons();
  const bySubject = new Map<string, CatalogSubject>();

  // Pre-populate with all 5 curriculum subjects
  for (const slug of SUBJECT_ORDER) {
    bySubject.set(slug, {
      slug,
      label: getSubjectLabel(slug),
      itemCount: 0,
      topics: [],
    });
  }

  for (const lesson of lessons) {
    const subject = bySubject.get(lesson.subjectSlug) ?? {
      slug: lesson.subjectSlug,
      label: lesson.subjectLabel,
      itemCount: 0,
      topics: [],
    };

    const itemCount = pool.filter((item) => item.topicSlug === lesson.topicSlug).length;
    subject.topics.push({ slug: lesson.topicSlug, title: lesson.topicTitle, itemCount });
    subject.itemCount += itemCount;

    bySubject.set(lesson.subjectSlug, subject);
  }

  const subjects = [...bySubject.values()].sort(
    (a, b) => subjectSortIndex(a.slug) - subjectSortIndex(b.slug),
  );

  let totalTopics = 0;
  for (const s of subjects) {
    totalTopics += s.topics.length;
  }

  cachedCatalog = {
    totalItems: pool.length,
    totalTopics,
    subjects,
  };

  return cachedCatalog;
}

export function countScopeItems(scope: GameScope): number {
  return filterByScope(getQuestionPool(), scope).length;
}

export function describeScope(scope: GameScope): string {
  if (scope.mode === "karisik") return "Karışık";

  const catalog = getCatalog();
  const subject = catalog.subjects.find((entry) => entry.slug === scope.subjectSlug);
  if (!subject) return "Karışık";
  if (scope.mode === "ders") return subject.label;

  const topic = subject.topics.find((entry) => entry.slug === scope.topicSlug);
  return topic ? topic.title : subject.label;
}
